import { randomUUID } from "node:crypto";
import type { AiConfig } from "@/lib/ai/config";
import type { Clock } from "@/lib/ingestion/pipeline";
import { logEvent } from "@/lib/log";
import type { InformationRequestRepository, InformationRequestRow, InformationTarget } from "@/lib/store/information-types";
import type { InvestigationRepository } from "@/lib/store/investigation-types";
import type { EventDraft } from "@/lib/store/types";
import { UniqueViolationError } from "@/lib/store/types";
import { INFO_GAPS_VERSION, sameGaps, type InformationGap } from "./gaps";
import { INFO_QUESTIONS_PROMPT_VERSION, phraseQuestions } from "./phrase";

export interface InformationSyncDeps {
  requests: InformationRequestRepository;
  /** Rewording only. Absent or `none` keeps the rule wording. */
  ai?: AiConfig;
  remoteAllowed?: (tenantId: string) => Promise<boolean>;
}

export interface SyncContext {
  tenantId: string;
  target: InformationTarget;
  gaps: readonly InformationGap[];
  /** Short signal label, for AI rewording only. Never stored on the request. */
  label: string;
  correlationId: string;
  signalId: string | null;
  investigations: InvestigationRepository;
  clock: Clock;
}

export type SyncResult =
  | { status: "requested"; requestId: string }
  | { status: "kept"; requestId: string }
  | { status: "closed"; requestId: string }
  | { status: "none"; requestId: null };

export const newRequestId = () => `IR-${randomUUID().replaceAll("-", "").slice(0, 12)}`;

function event(ctx: SyncContext, type: EventDraft["type"], status: EventDraft["status"], method: EventDraft["method"], metadata: EventDraft["metadata"]): EventDraft {
  return {
    caseId: "caseId" in ctx.target ? ctx.target.caseId : null,
    signalId: ctx.signalId,
    correlationId: ctx.correlationId,
    type,
    stage: "review",
    status,
    occurredAt: ctx.clock.now().toISOString(),
    durationMs: null,
    method,
    retryCount: 0,
    errorClass: null,
    metadata: { actor: "system", ...metadata },
    dataMode: "live",
  };
}

async function closeOpen(deps: InformationSyncDeps, ctx: SyncContext, open: InformationRequestRow, reason: "no_longer_needed" | "superseded") {
  if (!(await deps.requests.close(ctx.tenantId, open.id, reason, ctx.clock.now().toISOString()))) return false;
  await ctx.investigations.transaction((tx) =>
    tx.insertEvents(ctx.tenantId, [event(ctx, "information.closed", "completed", { kind: "rule", name: INFO_GAPS_VERSION }, { requestId: open.id, reason })]),
  );
  return true;
}

/**
 * Keeps at most one open information request per case or held signal in line with the latest gaps: opens one
 * when facts are missing, keeps it when the same questions still apply, replaces it when they changed, and
 * closes it when nothing is missing any more. Every change writes an event; the team sees open requests in the
 * review queue and the header.
 */
export async function syncInformationRequest(deps: InformationSyncDeps, ctx: SyncContext): Promise<SyncResult> {
  const open = await deps.requests.findOpen(ctx.tenantId, ctx.target);
  if (ctx.gaps.length === 0) {
    if (open && (await closeOpen(deps, ctx, open, "no_longer_needed"))) return { status: "closed", requestId: open.id };
    return { status: "none", requestId: null };
  }
  if (open && sameGaps(open.questions, ctx.gaps)) return { status: "kept", requestId: open.id };
  if (open) await closeOpen(deps, ctx, open, "superseded");

  const phrased = await phraseQuestions(ctx.gaps, { tenantId: ctx.tenantId, label: ctx.label }, deps.ai, deps.remoteAllowed);
  if (phrased.detail) logEvent("info", "information.phrasing", { detail: phrased.detail, phrasedBy: phrased.phrasedBy });
  const at = ctx.clock.now().toISOString();
  const row: InformationRequestRow = {
    tenantId: ctx.tenantId,
    id: newRequestId(),
    caseId: "caseId" in ctx.target ? ctx.target.caseId : null,
    signalId: "signalId" in ctx.target ? ctx.target.signalId : null,
    status: "open",
    questions: phrased.questions.map((q) => ({ key: q.key, field: q.field, subject: q.subject, text: q.text, why: q.why })),
    ruleVersion: INFO_GAPS_VERSION,
    phrasedBy: phrased.phrasedBy,
    model: phrased.model,
    answer: null,
    answeredBy: null,
    answeredByName: null,
    answeredAt: null,
    answerSignalId: null,
    resultCaseId: null,
    closedReason: null,
    createdAt: at,
    updatedAt: at,
  };
  try {
    await deps.requests.insert(row);
  } catch (error) {
    if (!(error instanceof UniqueViolationError)) throw error;
    const winner = await deps.requests.findOpen(ctx.tenantId, ctx.target);
    if (winner) return { status: "kept", requestId: winner.id };
    throw error;
  }
  const method: EventDraft["method"] =
    phrased.phrasedBy === "rules"
      ? { kind: "rule", name: INFO_GAPS_VERSION }
      : { kind: "model", name: `${INFO_QUESTIONS_PROMPT_VERSION}:${phrased.phrasedBy}` };
  await ctx.investigations.transaction((tx) =>
    tx.insertEvents(ctx.tenantId, [
      event(ctx, "information.requested", "waiting", method, {
        requestId: row.id,
        questions: row.questions.length,
        gaps: row.questions.map((q) => q.key).join(",").slice(0, 120),
        phrasedBy: row.phrasedBy,
      }),
    ]),
  );
  return { status: "requested", requestId: row.id };
}
