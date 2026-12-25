"use server";

import { revalidatePath } from "next/cache";
import { canReview } from "@/lib/auth/roles";
import { SessionError } from "@/lib/auth/session";
import { answerInformationRequest, InformationRequestClosedError, InformationRequestNotFoundError } from "@/lib/information/answer";
import { dismissInformationRequest, InformationRequestNotDismissableError } from "@/lib/information/dismiss";
import { AuthorizationDeniedError } from "@/lib/actions/errors";
import { logEvent } from "@/lib/log";
import { getOperatorLimiter, getTenantRuntime, investigationDeps, requireMember } from "@/lib/runtime";
import { informationAnswerSchema } from "@/lib/store/information-types";
import type { InformationAnswerState } from "./information-state";

const REQUEST_ID = /^IR-[0-9a-f]{12}$/;

const text = (formData: FormData, name: string): string | undefined => {
  const value = formData.get(name);
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

/** Parses the answer form. The schema, not the form, decides what is valid. */
function parseAnswer(formData: FormData) {
  const quantityValue = text(formData, "quantityValue");
  const quantityUnit = text(formData, "quantityUnit");
  return informationAnswerSchema.safeParse({
    purchaseOrder: text(formData, "purchaseOrder"),
    supplier: text(formData, "supplier"),
    material: text(formData, "material"),
    quantity: quantityValue === undefined ? undefined : { value: Number(quantityValue), unit: quantityUnit },
    confirmation: text(formData, "confirmation"),
    note: text(formData, "note"),
  });
}

/**
 * A team member answers an information request. Requires an active member with a review role; the tenant comes
 * from the session. The answer is stored as a reported signal and the investigation re-runs (docs/information-requests.md).
 */
export async function submitInformationAnswer(_previous: InformationAnswerState, formData: FormData): Promise<InformationAnswerState> {
  const requestId = formData.get("requestId");
  if (typeof requestId !== "string" || !REQUEST_ID.test(requestId)) return { status: "error", message: "Invalid request." };
  const parsed = parseAnswer(formData);
  if (!parsed.success) {
    const empty = parsed.error.issues.some((i) => i.message === "empty_answer");
    return { status: "error", message: empty ? "Answer at least one question, or add a note." : "Check the values: codes use letters, digits and dashes; quantities need a unit." };
  }
  try {
    const actor = await requireMember();
    if (!canReview(actor.role)) return { status: "error", message: "Your role cannot answer information requests." };
    if (!getOperatorLimiter().check("information-answer").allowed) {
      return { status: "error", message: "Too many answers in a minute. Wait and try again." };
    }
    const runtime = await getTenantRuntime(actor.tenantId);
    const result = await answerInformationRequest(
      {
        requests: runtime.informationRequests,
        pipeline: { repo: runtime.repo, caseIndex: runtime.caseIndex },
        investigation: investigationDeps(runtime),
      },
      runtime.tenantId,
      requestId,
      parsed.data,
      { userId: actor.userId, displayName: actor.displayName },
    );
    logEvent("info", "information.answered", { requestId, userId: actor.userId, caseId: result.caseId, investigation: result.investigation?.status ?? "not_run" });
    revalidatePath("/review");
    revalidatePath("/investigations");
    revalidatePath("/live-activity");
    revalidatePath("/overview");
    if (result.caseId) revalidatePath(`/investigations/${result.caseId}`);

    if (!result.caseId || result.investigation?.status === "failed") {
      return { status: "done", caseId: result.caseId, message: "Answer saved, but the investigation could not run. The failure is recorded in Live Activity." };
    }
    const followUp = await runtime.informationRequests.findOpen(runtime.tenantId, { caseId: result.caseId });
    return {
      status: "done",
      caseId: result.caseId,
      message: followUp
        ? `Answer saved and ${result.caseId} re-ran. Some facts are still missing, so a follow-up question was asked.`
        : `Answer saved and ${result.caseId} re-ran with it.`,
    };
  } catch (error) {
    if (error instanceof SessionError) return { status: "error", message: "Sign in required." };
    if (error instanceof InformationRequestNotFoundError) return { status: "error", message: "Not found for this organization." };
    if (error instanceof InformationRequestClosedError) return { status: "error", message: "This request was already answered or closed." };
    logEvent("error", "information.answer_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The answer could not be processed. Reload the queue to see whether it was recorded." };
  }
}

/** A team member marks a held message as not supply-related. Requires a review role; the tenant comes from the session. */
export async function dismissInformationRequestAction(_previous: InformationAnswerState, formData: FormData): Promise<InformationAnswerState> {
  const requestId = formData.get("requestId");
  if (typeof requestId !== "string" || !REQUEST_ID.test(requestId)) return { status: "error", message: "Invalid request." };
  const note = text(formData, "note")?.slice(0, 400);
  try {
    const actor = await requireMember();
    if (!canReview(actor.role)) return { status: "error", message: "Your role cannot answer information requests." };
    if (!getOperatorLimiter().check("information-answer").allowed) {
      return { status: "error", message: "Too many answers in a minute. Wait and try again." };
    }
    const runtime = await getTenantRuntime(actor.tenantId);
    await dismissInformationRequest(
      { requests: runtime.informationRequests, governance: runtime.governance, investigations: runtime.investigations },
      runtime.tenantId,
      requestId,
      actor,
      note ? `Not supply-related: ${note}` : "Marked not supply-related.",
    );
    logEvent("info", "information.dismissed", { requestId, userId: actor.userId });
    revalidatePath("/review");
    revalidatePath("/live-activity");
    revalidatePath("/overview");
    return { status: "done", caseId: null, message: "Marked as not supply-related. The message was removed from the queue." };
  } catch (error) {
    if (error instanceof SessionError) return { status: "error", message: "Sign in required." };
    if (error instanceof AuthorizationDeniedError) return { status: "error", message: "Your role cannot answer information requests." };
    if (error instanceof InformationRequestNotFoundError) return { status: "error", message: "Not found for this organization." };
    if (error instanceof InformationRequestClosedError) return { status: "error", message: "This request was already answered or closed." };
    if (error instanceof InformationRequestNotDismissableError) {
      return { status: "error", message: "This question belongs to an open investigation. Dismiss the investigation from its page instead." };
    }
    logEvent("error", "information.dismiss_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The message could not be dismissed. Reload the queue to see whether it was recorded." };
  }
}
