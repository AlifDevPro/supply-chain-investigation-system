import type { SessionUser } from "@/lib/auth/session";
import { canReview } from "@/lib/auth/roles";
import { AuthorizationDeniedError } from "@/lib/actions/errors";
import type { Clock } from "@/lib/ingestion/pipeline";
import { systemClock } from "@/lib/ingestion/pipeline";
import { recordReviewDecision } from "@/lib/review/decide";
import type { GovernanceRepository } from "@/lib/store/governance-types";
import type { InformationRequestRepository } from "@/lib/store/information-types";
import type { InvestigationRepository } from "@/lib/store/investigation-types";
import { InformationRequestClosedError, InformationRequestNotFoundError } from "./answer";

/** Only questions about a held message can be dismissed; a case is dismissed through its own review decision. */
export class InformationRequestNotDismissableError extends Error {}

export interface DismissDeps {
  requests: InformationRequestRepository;
  governance: GovernanceRepository;
  investigations: InvestigationRepository;
  clock?: Clock;
}

/**
 * A team member marks a held message as not supply-related: the open request closes as `dismissed`, a `dismiss`
 * review decision is recorded against the signal (so it leaves the review queue), and an `information.closed`
 * event is written. Requires a review role; the tenant comes from the caller's verified session.
 */
export async function dismissInformationRequest(
  deps: DismissDeps,
  tenantId: string,
  requestId: string,
  actor: SessionUser,
  rationale: string,
): Promise<{ signalId: string }> {
  if (!canReview(actor.role)) throw new AuthorizationDeniedError();
  const clock = deps.clock ?? systemClock;
  const request = await deps.requests.get(tenantId, requestId);
  if (!request) throw new InformationRequestNotFoundError(requestId);
  if (request.status !== "open") throw new InformationRequestClosedError(requestId);
  if (request.caseId || !request.signalId) throw new InformationRequestNotDismissableError(requestId);
  const signalId = request.signalId;
  const now = clock.now();
  if (!(await deps.requests.close(tenantId, requestId, "dismissed", now.toISOString()))) throw new InformationRequestClosedError(requestId);
  await recordReviewDecision({
    tenantId,
    signalId,
    decision: "dismiss",
    rationale,
    actor,
    governance: deps.governance,
    investigations: deps.investigations,
    now,
  });
  await deps.investigations.transaction((tx) =>
    tx.insertEvents(tenantId, [
      {
        caseId: null,
        signalId,
        correlationId: `corr-${requestId}`,
        type: "information.closed",
        stage: "review",
        status: "completed",
        occurredAt: now.toISOString(),
        durationMs: null,
        method: { kind: "system", name: "information-dismiss.v1" },
        retryCount: 0,
        errorClass: null,
        metadata: { actor: actor.displayName, requestId, reason: "dismissed" },
        dataMode: "live",
      },
    ]),
  );
  return { signalId };
}
