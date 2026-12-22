"use server";

import { revalidatePath } from "next/cache";
import { askAssistant } from "@/lib/assistant/service";
import type { AssistantFailureCode, AssistantQueryView } from "@/lib/assistant/types";
import { SessionError } from "@/lib/auth/session";
import { logEvent } from "@/lib/log";
import { assistantServiceDeps, getAssistantLimiter, getRuntime, forTenant, requireMember } from "@/lib/runtime";

export type AskState =
  | { status: "idle" }
  | { status: "failed"; failure: AssistantFailureCode | "signed_out"; question: string }
  | { status: "done"; view: AssistantQueryView };

function questionFrom(formData: FormData): string {
  const followUp = formData.get("followUp");
  const value = typeof followUp === "string" && followUp.trim() ? followUp : formData.get("question");
  return typeof value === "string" ? value : "";
}

export async function askAction(_prev: AskState, formData: FormData): Promise<AskState> {
  const question = questionFrom(formData).slice(0, 2000);
  try {
    const member = await requireMember();
    if (!getAssistantLimiter().check(`assistant-${member.userId}`).allowed) {
      return { status: "failed", failure: "rate_limited", question };
    }
    const runtime = forTenant(await getRuntime(), member.tenantId);
    const result = await askAssistant(assistantServiceDeps(runtime), member, question);
    if (!result.ok) return { status: "failed", failure: result.failure, question };
    logEvent("info", "assistant.asked", {
      queryId: result.view.id,
      tenantId: member.tenantId,
      userId: member.userId,
      status: result.view.status,
      durationMs: result.view.durationMs,
    });
    revalidatePath("/assistant");
    return { status: "done", view: result.view };
  } catch (error) {
    if (error instanceof SessionError) return { status: "failed", failure: "signed_out", question };
    logEvent("error", "assistant.ask_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "failed", failure: "store_error", question };
  }
}
