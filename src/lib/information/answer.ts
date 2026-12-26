import { errorClassSchema } from "@/lib/domain/events";
import { processSignal, systemClock, type PipelineDeps } from "@/lib/ingestion/pipeline";
import { classifyError, investigateSignal, type InvestigationDeps, type InvestigationOutcome } from "@/lib/investigation/run";
import type { InformationAnswer, InformationRequestRepository, InformationRequestRow } from "@/lib/store/information-types";
import type { EventDraft } from "@/lib/store/types";
import { INFORMATION_SOURCE_SYSTEM } from "./gaps";

export class InformationRequestNotFoundError extends Error {}
/** The request was answered or closed before this answer arrived. Nothing was recorded. */
export class InformationRequestClosedError extends Error {}

export interface AnswerDeps {
  requests: InformationRequestRepository;
  pipeline: PipelineDeps;
  investigation: InvestigationDeps;
}

export interface AnswerResult {
  requestId: string;
  answerSignalId: string | null;
  caseId: string | null;
  investigation: InvestigationOutcome | null;
}

export interface SavedInformationAnswer {
  request: InformationRequestRow;
  answered: InformationRequestRow;
  answer: InformationAnswer;
  actor: { userId: string; displayName: string };
  at: string;
}

const CONFIRMATION_TEXT: Record<NonNullable<InformationAnswer["confirmation"]>, string> = {
  confirmed: "confirmed by the supplier",
  not_confirmed: "not confirmed by the supplier",
  unknown: "confirmation status unknown",
};

/**
 * The answer as a signal input. It is a team member's report (`manual_report`, source system
 * `information-request`), so the investigation treats it as reported evidence, never as verified fact.
 */
export function answerSignalInput(request: InformationRequestRow, answer: InformationAnswer, answeredByName: string) {
  const parts: string[] = [];
  if (answer.purchaseOrder) parts.push(`Purchase order: ${answer.purchaseOrder}.`);
  if (answer.supplier) parts.push(`Supplier: ${answer.supplier}.`);
  if (answer.material) parts.push(`Material: ${answer.material}.`);
  if (answer.quantity) parts.push(`Quantity: ${answer.quantity.value} ${answer.quantity.unit}.`);
  if (answer.confirmation) parts.push(`Supplier report: ${CONFIRMATION_TEXT[answer.confirmation]}.`);
  if (answer.note) parts.push(`Note: ${answer.note}`);
  const references: Record<string, string> = {};
  if (answer.purchaseOrder) references.purchaseOrder = answer.purchaseOrder;
  if (answer.material) references.material = answer.material;
  return {
    sourceType: "manual_report" as const,
    sourceSystem: INFORMATION_SOURCE_SYSTEM,
    sourceRecordId: request.id,
    label: `Team answer to ${request.id} from ${answeredByName}`.slice(0, 200),
    excerpt: parts.join(" ").slice(0, 600),
    ...(Object.keys(references).length ? { references } : {}),
    ...(answer.quantity ? { quantity: answer.quantity } : {}),
    dataMode: "live" as const,
  };
}

/** Persist the person's answer before starting the slower investigation work. */
export async function saveInformationAnswer(
  deps: AnswerDeps,
  tenantId: string,
  requestId: string,
  answer: InformationAnswer,
  actor: { userId: string; displayName: string },
): Promise<SavedInformationAnswer> {
  const request = await deps.requests.get(tenantId, requestId);
  if (!request) throw new InformationRequestNotFoundError(requestId);
  if (request.status !== "open") throw new InformationRequestClosedError(requestId);
  const at = (deps.investigation.clock ?? systemClock).now().toISOString();
  const claimed = await deps.requests.markAnswered(tenantId, requestId, {
    answer,
    answeredBy: actor.userId,
    answeredByName: actor.displayName,
    at,
  });
  if (!claimed) throw new InformationRequestClosedError(requestId);
  return { request, answered: { ...request, status: "answered", answer }, answer, actor, at };
}

/** Process an already saved answer. This can run after the user has received save confirmation. */
export async function processSavedInformationAnswer(
  deps: AnswerDeps,
  tenantId: string,
  saved: SavedInformationAnswer,
): Promise<AnswerResult> {
  const { request, answered, answer, actor } = saved;
  const clock = deps.investigation.clock ?? systemClock;
  const result: AnswerResult = { requestId: request.id, answerSignalId: null, caseId: request.caseId, investigation: null };
  let processed: Awaited<ReturnType<typeof processSignal>> | null = null;

  try {
    processed = await processSignal(tenantId, JSON.stringify(answerSignalInput(request, answer, actor.displayName)), deps.pipeline);
    if (processed.kind !== "rejected") result.answerSignalId = processed.signalId;
    if (!result.caseId && request.signalId) {
      const opened = await investigateSignal(tenantId, request.signalId, deps.investigation, {
        operator: true,
        actor: actor.displayName,
        requestInformation: false,
      });
      result.caseId = opened.caseId;
      if (!opened.caseId) result.investigation = opened;
    }
    if (result.caseId && processed?.kind === "accepted") {
      result.investigation = await investigateSignal(tenantId, processed.signalId, deps.investigation, {
        attachTo: result.caseId,
        actor: actor.displayName,
      });
    }
  } catch (error) {
    result.investigation = { status: "failed", caseId: result.caseId, runId: null, detail: classifyError(error) };
  }

  await deps.requests.recordResult(tenantId, request.id, { answerSignalId: result.answerSignalId, resultCaseId: result.caseId, at: clock.now().toISOString() });
  await recordProvided(deps, tenantId, answered, result, actor.displayName);
  return result;
}

async function recordProvided(deps: AnswerDeps, tenantId: string, request: InformationRequestRow, result: AnswerResult, actor: string) {
  const clock = deps.investigation.clock ?? systemClock;
  const draft: EventDraft = {
    caseId: result.caseId,
    signalId: result.answerSignalId,
    correlationId: `corr-${request.id}`,
    type: "information.provided",
    stage: "review",
    status: result.investigation?.status === "failed" || result.caseId === null ? "failed" : "completed",
    occurredAt: clock.now().toISOString(),
    durationMs: null,
    method: { kind: "system", name: "information-answer.v1" },
    retryCount: 0,
    errorClass: result.investigation?.status === "failed" ? (errorClassSchema.safeParse(result.investigation.detail).data ?? "internal_error") : null,
    metadata: {
      actor,
      requestId: request.id,
      answered: Object.keys(request.answer ?? {}).length,
      investigation: result.investigation?.status ?? "not_run",
    },
    dataMode: "live",
  };
  await deps.investigation.investigations.transaction((tx) => tx.insertEvents(tenantId, [draft]));
}

/**
 * Records a team member's answer and feeds it back into the investigation:
 *  1. claims the open request (a second answer, or an answer to a closed request, is refused);
 *  2. stores the answer as a reported signal through the normal ingestion pipeline;
 *  3. for a held signal, opens its investigation first (operator open, as the answering member);
 *  4. links the answer signal to the case and re-runs the investigation, which re-evaluates the gaps and may ask
 *     a new, narrower question.
 * The tenant comes from the caller's verified session; the request id is looked up within it.
 */
export async function answerInformationRequest(
  deps: AnswerDeps,
  tenantId: string,
  requestId: string,
  answer: InformationAnswer,
  actor: { userId: string; displayName: string },
): Promise<AnswerResult> {
  const saved = await saveInformationAnswer(deps, tenantId, requestId, answer, actor);
  return processSavedInformationAnswer(deps, tenantId, saved);
}
