import { describe, expect, it } from "vitest";
import { caseStateSchema } from "@/lib/domain";
import { FLOW_STEPS, lifecycleFlow } from "./lifecycle-flow";

describe("lifecycleFlow", () => {
  it("assigns every case state to exactly one step or to blocked", () => {
    const covered = [...FLOW_STEPS.flatMap((s) => s.states), "blocked"];
    expect(new Set(covered).size).toBe(covered.length);
    expect(new Set(covered)).toEqual(new Set(caseStateSchema.options));
  });

  it("groups counts by step and keeps the total", () => {
    const flow = lifecycleFlow([
      { state: "received", count: 1 },
      { state: "triaging", count: 2 },
      { state: "needs_review", count: 3 },
      { state: "awaiting_approval", count: 1 },
      { state: "resolved", count: 4 },
      { state: "failed", count: 1 },
      { state: "blocked", count: 2 },
    ]);
    const counts = Object.fromEntries(flow.steps.map((s) => [s.key, s.count]));
    expect(counts).toEqual({ intake: 3, investigating: 0, review: 4, action: 0, verification: 0, closed: 5 });
    expect(flow.blocked).toBe(2);
    expect(flow.total).toBe(14);
  });

  it("returns zeros, not missing steps, for an empty distribution", () => {
    const flow = lifecycleFlow([]);
    expect(flow.steps).toHaveLength(FLOW_STEPS.length);
    expect(flow.steps.every((s) => s.count === 0)).toBe(true);
    expect(flow.total).toBe(0);
  });
});
