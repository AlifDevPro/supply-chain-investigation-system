import { describe, expect, it } from "vitest";
import type { InvestigationEvent } from "@/lib/domain/events";
import type { SignalRecord } from "@/lib/domain/processing";
import { buildActivityFeed } from "./feed";

let seq = 0;
function event(type: InvestigationEvent["type"], extra: Partial<InvestigationEvent> = {}): InvestigationEvent {
  seq++;
  return {
    id: `EV-${seq}`, sequence: seq, tenantId: "t", caseId: null, signalId: null, correlationId: "corr-1", type, stage: "intake",
    status: "completed", occurredAt: `2026-10-24T10:00:${String(seq).padStart(2, "0")}.000Z`, durationMs: null, method: null,
    retryCount: 0, errorClass: null, metadata: {}, dataMode: "live", ...extra,
  } as InvestigationEvent;
}

function signal(extra: Partial<SignalRecord> = {}): SignalRecord {
  return {
    id: "SIG-1", correlationId: "corr-1", receivedAt: "2026-10-24T10:00:00.000Z", sourceType: "supplier_email", sourceSystem: "gmail",
    label: "PO-77410 delayed 4 days", processingStatus: "triaged", dedupeStatus: "unique", duplicateOf: null, revisionOf: null,
    triageOutcome: "relevant", reasonCodes: [], requiresReview: false, ruleVersion: "t.v1", caseId: null, dataMode: "live", ...extra,
  };
}

describe("buildActivityFeed", () => {
  it("shows one row per message with its source, subject and what finally happened", () => {
    const events = [
      event("signal.received", { signalId: "SIG-1" }),
      event("triage.completed", { signalId: "SIG-1", stage: "triaged" }),
      event("investigation.created", { signalId: "SIG-1", caseId: "INV-3001", stage: "case" }),
      event("connector.message_received", { signalId: "SIG-1", correlationId: "corr-run", stage: "integration", metadata: { connector: "gmail", result: "case_opened" } }),
    ];
    const feed = buildActivityFeed(events, [signal({ caseId: "INV-3001" })]);
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({
      source: { kind: "provider", name: "Gmail", logo: "/brands/gmail.svg" },
      title: "PO-77410 delayed 4 days",
      kind: "Supplier email",
      text: "Opened investigation INV-3001.",
      tone: "good",
      link: { href: "/investigations/INV-3001", label: "INV-3001" },
      correlationId: "corr-1",
      integration: true,
      steps: 3,
    });
  });

  it("says plainly when nothing was opened, when the team was asked, and when a message was a duplicate or rejected", () => {
    const irrelevant = buildActivityFeed([event("triage.completed", { signalId: "SIG-1" })], [signal({ triageOutcome: "irrelevant" })]);
    expect(irrelevant[0]).toMatchObject({ text: "Not a supply disruption, so no case was opened.", tone: "muted" });

    const asked = buildActivityFeed([event("signal.held_for_review", { signalId: "SIG-1" }), event("information.requested", { signalId: "SIG-1" })], [signal()]);
    expect(asked[0]).toMatchObject({ tone: "wait", link: { href: "/review#information" } });

    expect(buildActivityFeed([], [signal({ processingStatus: "duplicate" })])[0]!.text).toMatch(/Already received/);
    expect(buildActivityFeed([], [signal({ processingStatus: "rejected" })])[0]!.tone).toBe("bad");
  });

  it("names non-connector sources without inventing a provider", () => {
    const feed = buildActivityFeed([], [
      signal({ id: "S-A", correlationId: "a", sourceSystem: "erp-webhook", sourceType: "shipment" }),
      signal({ id: "S-B", correlationId: "b", sourceSystem: "information-request", sourceType: "manual_report" }),
    ]);
    expect(feed.find((i) => i.id === "S-A")!.source).toEqual({ kind: "api", name: "erp-webhook" });
    expect(feed.find((i) => i.id === "S-B")!.source).toEqual({ kind: "team", name: "Your team" });
    expect(feed.every((i) => !i.integration)).toBe(true);
  });

  it("keeps connection problems, hides routine empty checks and private Ask AI questions", () => {
    const feed = buildActivityFeed(
      [
        event("connector.poll_started", { stage: "integration", correlationId: "r1", metadata: { connector: "gmail" } }),
        event("connector.poll_completed", { stage: "integration", correlationId: "r1", metadata: { connector: "gmail", messages: 0 } }),
        event("connector.poll_failed", { stage: "integration", correlationId: "r2", status: "failed", errorClass: "source_unavailable", metadata: { connector: "zoho_inventory" } }),
        event("assistant.answered", { stage: "assistant", correlationId: "q1" }),
      ],
      [],
    );
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({ source: { name: "Zoho Inventory" }, tone: "bad", correlationId: null, integration: true });
    expect(feed[0]!.text).toMatch(/^Check failed/);
  });

  it("groups a case re-run into one row and orders rows newest first", () => {
    const feed = buildActivityFeed(
      [
        event("evidence.retrieved", { correlationId: "rerun", caseId: "INV-9", stage: "evidence" }),
        event("investigation.updated", { correlationId: "rerun", caseId: "INV-9", stage: "case" }),
      ],
      [signal({ receivedAt: "2026-10-23T09:00:00.000Z" })],
    );
    expect(feed.map((i) => i.title)).toEqual(["Investigation INV-9", "PO-77410 delayed 4 days"]);
    expect(feed[0]).toMatchObject({ text: "Added to investigation INV-9.", steps: 2, kind: "Case update" });
  });
});
