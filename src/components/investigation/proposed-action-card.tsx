"use client";

import { useActionState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { approveProposedAction, rejectProposedAction, verifyProposedOutcome } from "@/app/(workspace)/investigations/action-actions";
import { ACTION_IDLE } from "@/app/(workspace)/investigations/action-state";
import { Button } from "@/components/ui/button";
import type { ProposedAction } from "@/lib/domain";
import type { Role } from "@/lib/auth/roles";
import { canApprove, canVerifyOutcome } from "@/lib/auth/roles";
import { isRole } from "@/lib/auth/roles";
import { humanize } from "@/lib/format";

const ORIGIN_LABEL: Record<ProposedAction["origin"], string> = {
  ai_suggested: "AI-suggested",
  rule_suggested: "Rule-suggested",
};

function statusLabel(status: ProposedAction["status"]): string {
  switch (status) {
    case "proposed":
    case "awaiting_approval": return "Not approved";
    case "approved": return "Approved · not executed";
    case "executing": return "Execution in progress";
    case "executed": return "Simulated execution recorded";
    case "outcome_verified": return "Outcome verified";
    case "failed": return "Execution failed";
    case "rejected": return "Rejected";
  }
}

export type ActionControls = {
  persisted: boolean;
  role: Role;
  digest: string | null;
};

function approveReason(action: ProposedAction, controls: ActionControls | undefined): string {
  if (!controls?.persisted || !controls.digest) {
    return "Fixture or display-only records cannot be approved.";
  }
  if (action.origin !== "rule_suggested") return "AI-suggested actions cannot be approved.";
  if (action.status !== "proposed" && action.status !== "awaiting_approval") {
    return `This action is ${humanize(action.status)}.`;
  }
  const required = isRole(action.requiredRole) ? action.requiredRole : null;
  if (!required || !canApprove(controls.role, required)) {
    return `This action requires the ${action.requiredRole} role. Your role cannot approve it.`;
  }
  return "";
}

/**
 * A recommendation is not an authorization. Approve checks role, version and digest on the server.
 * Synthetic execution never sends a message or writes business records.
 */
export function ProposedActionCard({ action, controls }: { action: ProposedAction; controls?: ActionControls }) {
  const [approveState, approve, approving] = useActionState(approveProposedAction, ACTION_IDLE);
  const [rejectState, reject, rejecting] = useActionState(rejectProposedAction, ACTION_IDLE);
  const [verifyState, verify, verifying] = useActionState(verifyProposedOutcome, ACTION_IDLE);
  const reason = approveReason(action, controls);
  const reasonId = `${action.id}-disabled-reason`;
  const canAct = reason === "";
  const required = isRole(action.requiredRole) ? action.requiredRole : "manager";
  const showVerify = action.status === "executed" && controls?.persisted;
  const verifyBlocked = !controls || !canVerifyOutcome(controls.role);
  const state = [approveState, rejectState, verifyState].find((s) => s.status !== "idle");

  return (
    <article aria-labelledby={`${action.id}-title`} className="investigation-card">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <span>{ORIGIN_LABEL[action.origin]}</span>
          {" · "}
          <span>{statusLabel(action.status)}</span>
        </p>
        <h3 id={`${action.id}-title`} className="text-[1.02rem] leading-6 font-semibold tracking-tight text-foreground">
          {action.title}
        </h3>
        <p className="sr-only">{action.rationale}</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-sm leading-6">
          {action.parameters.map((p) => (
            <div key={p.label} className="contents">
              <dt className="text-muted-foreground">{p.label}</dt>
              <dd className={p.label === "Supplier request draft" ? "max-w-2xl whitespace-pre-wrap rounded-md border border-border bg-muted/30 p-3 text-sm" : undefined}>{p.value}</dd>
            </div>
          ))}
          <dt className="text-muted-foreground">Who can approve</dt>
          <dd>{humanize(action.requiredRole)}</dd>
        </dl>
        {action.parameters.some((p) => p.label === "Supplier request draft") ? (
          <p className="text-xs text-muted-foreground">
            {action.status === "executed" || action.status === "outcome_verified"
              ? "This was a simulated execution. No supplier email was sent and the purchase order was not changed. Copy the draft into your normal supplier email channel, then update the case with the reply and any verified record changes."
              : "Draft only. Approval records the review decision; it does not send a message or change the purchase order."}
          </p>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <form action={approve} className="contents">
          <input type="hidden" name="actionId" value={action.id} />
          <input type="hidden" name="version" value={action.version} />
          <input type="hidden" name="digest" value={controls?.digest ?? ""} />
          <input type="hidden" name="caseId" value={action.caseId} />
          <Button size="sm" type="submit" disabled={!canAct || approving} aria-describedby={reasonId}>
            <Check aria-hidden="true" />
            {approving ? "Working…" : "Approve"}
          </Button>
        </form>
        <form action={reject} className="contents">
          <input type="hidden" name="actionId" value={action.id} />
          <input type="hidden" name="version" value={action.version} />
          <input type="hidden" name="digest" value={controls?.digest ?? ""} />
          <input type="hidden" name="caseId" value={action.caseId} />
          <input type="hidden" name="rationale" value="Rejected from the case workspace." />
          <Button size="sm" variant="outline" type="submit" disabled={!canAct || rejecting} aria-describedby={reasonId}>
            <X aria-hidden="true" />
            Reject
          </Button>
        </form>
        {showVerify ? (
          <form action={verify} className="contents">
            <input type="hidden" name="caseId" value={action.caseId} />
            <input type="hidden" name="actionId" value={action.id} />
            <Button size="sm" variant="outline" type="submit" disabled={verifyBlocked || verifying} aria-describedby={reasonId}>
              <ShieldCheck aria-hidden="true" />
              Record verified outcome
            </Button>
          </form>
        ) : null}
        <p id={reasonId} className="min-w-0 flex-1 basis-56 text-xs text-muted-foreground">
          {reason ||
            (showVerify && verifyBlocked
              ? "Only a manager can record a verified outcome."
              : `Needs approval from a ${required}. If the details change, it must be approved again.`)}
        </p>
        <div aria-live="polite" className="basis-full text-xs">
          {state?.status === "error" ? <p className="text-status-conflicted">{state.message}</p> : null}
          {state?.status === "done" ? <p className="text-muted-foreground">{state.message}</p> : null}
        </div>
      </div>
    </article>
  );
}
