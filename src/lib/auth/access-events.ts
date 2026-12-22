import { randomUUID } from "node:crypto";
import type { EventDraft, SignalRepository } from "@/lib/store/types";

export type AccessEventType = Extract<
  EventDraft["type"],
  `member.${string}` | `oauth_app.${string}` | `ai.${string}`
>;

/**
 * Records a team, OAuth-app or AI-setting change in the event log so it appears in Audit. Metadata holds ids,
 * roles and the acting user only: never tokens, secrets or invite links.
 */
export async function recordAccessEvent(
  signals: Pick<SignalRepository, "transaction">,
  tenantId: string,
  type: AccessEventType,
  metadata: Record<string, string | number | boolean>,
  now: Date = new Date(),
): Promise<void> {
  const draft: EventDraft = {
    signalId: null,
    caseId: null,
    correlationId: `access-${randomUUID()}`,
    type,
    stage: "access",
    status: "completed",
    occurredAt: now.toISOString(),
    durationMs: null,
    method: { kind: "system", name: "access.v1" },
    retryCount: 0,
    errorClass: null,
    metadata,
    dataMode: "live",
  };
  await signals.transaction((tx) => tx.insertEvents(tenantId, [draft]));
}
