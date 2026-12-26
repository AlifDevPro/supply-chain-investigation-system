import { randomUUID } from "node:crypto";
import type { ChatModel } from "@/lib/ai/chat";
import type { AiQueryRow, AssistantRepository } from "@/lib/store/assistant-types";
import type { EventDraft, SignalRepository } from "@/lib/store/types";
import { DEFAULT_LIMITS, runAssistant, type AssistantLimits } from "./engine";
import type { AssistantToolDeps, AssistantToolName } from "./tools";
import { MAX_QUESTION_CHARS, type AssistantFailureCode, type AssistantQueryView } from "./types";

export interface AssistantServiceDeps {
  assistant: AssistantRepository;
  signals: Pick<SignalRepository, "transaction">;
  /** Null when AI_PROVIDER has no chat model (none or mock). */
  model: ChatModel | null;
  tools: AssistantToolDeps;
  limits?: AssistantLimits;
  now?: () => Date;
  newId?: () => string;
}

export function toQueryView(row: AiQueryRow): AssistantQueryView {
  return {
    id: row.id,
    question: row.question,
    status: row.result ? row.status : "failed",
    failure: row.result ? row.failureCode : (row.failureCode ?? "invalid_output"),
    result: row.result,
    toolNames: row.toolNames,
    model: row.model,
    durationMs: row.durationMs,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    createdAt: row.createdAt,
  };
}

const ERROR_CLASS: Record<AssistantFailureCode, EventDraft["errorClass"]> = {
  not_configured: null,
  disabled: null,
  rate_limited: null,
  invalid_question: "validation_error",
  timeout: "timeout",
  unavailable: "source_unavailable",
  invalid_output: "validation_error",
  tool_budget: "validation_error",
  store_error: "internal_error",
};

async function recordAssistantEvent(
  signals: Pick<SignalRepository, "transaction">,
  tenantId: string,
  row: AiQueryRow,
  actor: string | undefined,
): Promise<void> {
  const metadata: Record<string, string | number | boolean> = {
    queryId: row.id,
    userId: row.userId,
    tools: row.toolNames.length,
    model: row.model.slice(0, 100),
  };
  if (row.inputTokens !== null) metadata.inputTokens = row.inputTokens;
  if (row.outputTokens !== null) metadata.outputTokens = row.outputTokens;
  if (row.failureCode) metadata.failure = row.failureCode;
  if (actor) metadata.actor = actor.slice(0, 120);
  const draft: EventDraft = {
    signalId: null,
    caseId: null,
    correlationId: `assistant-${row.id}`,
    type: row.status === "answered" ? "assistant.answered" : "assistant.failed",
    stage: "assistant",
    status: row.status === "answered" ? "completed" : "failed",
    occurredAt: row.createdAt,
    durationMs: row.durationMs,
    method: { kind: "model", name: `${row.provider}:${row.model}`.slice(0, 120) },
    retryCount: 0,
    errorClass: row.failureCode ? ERROR_CLASS[row.failureCode] : null,
    metadata,
    dataMode: "live",
  };
  await signals.transaction((tx) => tx.insertEvents(tenantId, [draft]));
}

/**
 * Answers a member's question for their organization. Refuses before any model call when AI is not configured on
 * the server or the organization has not opted in, so no organization data leaves the server in those cases.
 */
export async function askAssistant(
  deps: AssistantServiceDeps,
  member: { tenantId: string; userId: string; displayName?: string },
  rawQuestion: string,
  options: { onToolStart?: (tool: AssistantToolName) => void } = {},
): Promise<{ ok: true; view: AssistantQueryView } | { ok: false; failure: AssistantFailureCode }> {
  if (member.tenantId !== deps.tools.tenantId) throw new Error("Assistant tools must be scoped to the member's organization.");
  const question = rawQuestion.trim().slice(0, MAX_QUESTION_CHARS + 1);
  if (question.length < 3 || question.length > MAX_QUESTION_CHARS) return { ok: false, failure: "invalid_question" };
  if (!deps.model) return { ok: false, failure: "not_configured" };
  const settings = await deps.assistant.getSettings(member.tenantId);
  if (!settings?.enabled) return { ok: false, failure: "disabled" };

  const now = deps.now ?? (() => new Date());
  const outcome = await runAssistant({ question, model: deps.model, deps: { ...deps.tools, actorId: member.userId }, limits: deps.limits ?? DEFAULT_LIMITS,
    onToolStart: options.onToolStart,
  });
  const row: AiQueryRow = {
    tenantId: member.tenantId,
    id: deps.newId?.() ?? `AIQ-${randomUUID().slice(0, 12)}`,
    userId: member.userId,
    question,
    status: outcome.status,
    failureCode: outcome.status === "failed" ? outcome.failure : null,
    result: outcome.status === "answered" ? outcome.result : null,
    toolNames: outcome.toolNames,
    provider: deps.model.provider,
    model: deps.model.model,
    inputTokens: outcome.usage.inputTokens,
    outputTokens: outcome.usage.outputTokens,
    durationMs: Math.max(0, Math.round(outcome.durationMs)),
    createdAt: now().toISOString(),
  };
  await deps.assistant.insertQuery(row);
  await recordAssistantEvent(deps.signals, member.tenantId, row, member.displayName);
  return { ok: true, view: toQueryView(row) };
}

/** Turns AI on or off for an organization. Callers must have verified the member is a manager. */
export async function setAiEnabled(
  deps: Pick<AssistantServiceDeps, "assistant">,
  member: { tenantId: string; userId: string },
  enabled: boolean,
  now: Date = new Date(),
): Promise<void> {
  await deps.assistant.saveSettings({ tenantId: member.tenantId, enabled, updatedBy: member.userId, updatedAt: now.toISOString() });
}
