import type { CaseState } from "@/lib/domain";

export type FlowStepKey = "intake" | "investigating" | "review" | "action" | "verification" | "closed";

export interface FlowStep {
  key: FlowStepKey;
  label: string;
  states: readonly CaseState[];
  count: number;
}

/** Lifecycle states grouped into the steps of the investigation workflow, in order. `blocked` is a side branch. */
export const FLOW_STEPS: ReadonlyArray<Omit<FlowStep, "count">> = [
  { key: "intake", label: "Intake", states: ["received", "triaging"] },
  { key: "investigating", label: "Investigating", states: ["investigating"] },
  { key: "review", label: "Human review", states: ["needs_review", "awaiting_approval"] },
  { key: "action", label: "Action", states: ["approved", "executing"] },
  { key: "verification", label: "Verification", states: ["awaiting_verification"] },
  { key: "closed", label: "Closed", states: ["resolved", "rejected", "dismissed", "failed", "cancelled"] },
];

/**
 * Collapses a per-state distribution into workflow steps. Every state lands in exactly one step or in
 * `blocked`, so the step counts plus `blocked` always sum to the distribution total.
 */
export function lifecycleFlow(distribution: ReadonlyArray<{ state: CaseState; count: number }>): {
  steps: FlowStep[];
  blocked: number;
  total: number;
} {
  const byState = new Map<CaseState, number>();
  for (const { state, count } of distribution) byState.set(state, (byState.get(state) ?? 0) + count);
  const steps = FLOW_STEPS.map((s) => ({ ...s, count: s.states.reduce((n, st) => n + (byState.get(st) ?? 0), 0) }));
  const blocked = byState.get("blocked") ?? 0;
  const total = steps.reduce((n, s) => n + s.count, 0) + blocked;
  return { steps, blocked, total };
}
