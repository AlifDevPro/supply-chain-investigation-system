import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SignalRecord } from "@/lib/domain";
import { axeViolations } from "@/test/axe";
import { ActivityFlow } from "./activity-flow";
import { buildActivityFlow, flowOutcome } from "./flow";

const base: SignalRecord = {
  id: "SIG-1",
  correlationId: "corr-1",
  receivedAt: "2026-10-24T09:00:00.000Z",
  sourceType: "supplier_email",
  sourceSystem: "Mailbox A",
  label: "Navy twill late",
  processingStatus: "triaged",
  dedupeStatus: "unique",
  duplicateOf: null,
  revisionOf: null,
  triageOutcome: "high_impact",
  reasonCodes: [],
  requiresReview: false,
  ruleVersion: "triage.v1",
  caseId: "INV-1",
  dataMode: "synthetic",
};

const at = (m: number) => `2026-10-24T09:${String(m).padStart(2, "0")}:00.000Z`;

describe("flowOutcome", () => {
  it("routes each signal by its recorded status and case link", () => {
    expect(flowOutcome({ processingStatus: "rejected", caseId: null })).toBe("rejected");
    expect(flowOutcome({ processingStatus: "duplicate", caseId: "INV-1" })).toBe("duplicate");
    expect(flowOutcome({ processingStatus: "held_for_review", caseId: "INV-1" })).toBe("review");
    expect(flowOutcome({ processingStatus: "triaged", caseId: "INV-1" })).toBe("investigation");
    expect(flowOutcome({ processingStatus: "triaged", caseId: null })).toBe("no_action");
  });
});

describe("buildActivityFlow", () => {
  const signals: SignalRecord[] = [
    { ...base, id: "S1", receivedAt: at(1), sourceSystem: "Mailbox A" },
    { ...base, id: "S2", receivedAt: at(2), sourceSystem: "Mailbox A", processingStatus: "held_for_review" },
    { ...base, id: "S3", receivedAt: at(3), sourceSystem: "ERP B", processingStatus: "duplicate" },
    { ...base, id: "S4", receivedAt: at(4), sourceSystem: "Tracker C", caseId: null },
    { ...base, id: "S5", receivedAt: at(5), sourceSystem: "Feed D", processingStatus: "rejected", caseId: null },
  ];

  it("counts every recorded signal by source and outcome", () => {
    const m = buildActivityFlow(signals);
    expect(m.total).toBe(5);
    expect(m.sources.map((s) => [s.key, s.count])).toEqual([
      ["Mailbox A", 2],
      ["ERP B", 1],
      ["Feed D", 1],
      ["Tracker C", 1],
    ]);
    expect(m.outcomes).toEqual({ investigation: 1, review: 1, no_action: 1, duplicate: 1, rejected: 1 });
  });

  it("lists every source and every connected account, including accounts with no signals yet", () => {
    const m = buildActivityFlow(signals, [{ provider: "gmail", name: "ops@example.com" }]);
    expect(m.sources.map((s) => s.source.name)).toEqual(["Mailbox A", "ERP B", "Feed D", "Tracker C", "ops@example.com"]);
    expect(m.sources.find((s) => s.key === "ops@example.com")!.count).toBe(0);
  });

  it("attributes a provider's signals to its account when that provider has one account", () => {
    const gmail = { ...base, id: "G1", sourceSystem: "gmail" };
    const m = buildActivityFlow([gmail], [{ provider: "gmail", name: "ops@example.com" }]);
    expect(m.sources).toHaveLength(1);
    expect(m.sources[0]).toMatchObject({ key: "ops@example.com", count: 1 });
    expect(m.signals[0]!.sourceKey).toBe("ops@example.com");
  });

  it("lists every loaded signal oldest first, with no replay slice", () => {
    const m = buildActivityFlow(signals);
    expect(m.signals.map((r) => r.signalId)).toEqual(["S1", "S2", "S3", "S4", "S5"]);
  });
});

describe("ActivityFlow", () => {
  afterEach(() => vi.useRealTimers());

  it("stays still on load and lights a path only when a newly recorded signal appears", async () => {
    vi.useFakeTimers();
    const first = buildActivityFlow([base]);
    const { rerender, container } = render(<ActivityFlow model={first} />);
    const outcomes = screen.getByRole("list", { name: "Where signals ended up" });
    expect(within(outcomes).getByRole("link", { name: /Investigations/ })).toHaveAttribute("href", "/investigations");
    expect(screen.queryByText("How signals move through the platform")).toBeNull();
    expect(screen.getByRole("list", { name: "Accounts" })).toHaveTextContent("Mailbox A");
    expect(screen.queryByRole("button", { name: /replay/i })).toBeNull();

    act(() => vi.advanceTimersByTime(4000));
    expect(screen.queryByText(/New signal/)).toBeNull();

    const next = buildActivityFlow([base, { ...base, id: "SIG-2", receivedAt: at(5), processingStatus: "held_for_review", label: "Possible delay" }]);
    rerender(<ActivityFlow model={next} />);
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByText(/New signal from Mailbox A to Review queue/)).toBeInTheDocument();
    expect(screen.queryByText("Possible delay")).toBeNull();

    act(() => vi.advanceTimersByTime(700 * 3));
    expect(screen.queryByText(/New signal/)).toBeNull();

    vi.useRealTimers();
    expect(await axeViolations(container)).toEqual([]);
  });
});
