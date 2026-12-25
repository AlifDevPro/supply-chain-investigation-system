import { describe, expect, it } from "vitest";
import type { InvestigationEvent } from "@/lib/domain/events";
import { describeActivity } from "./activity-text";

function event(type: InvestigationEvent["type"], metadata: InvestigationEvent["metadata"], extra: Partial<InvestigationEvent> = {}): InvestigationEvent {
  return {
    id: "EV-1", sequence: 1, tenantId: "t", caseId: null, signalId: null, correlationId: "corr", type, stage: "integration",
    status: "completed", occurredAt: "2026-10-24T10:00:00.000Z", durationMs: null, method: null, retryCount: 0, errorClass: null,
    metadata, dataMode: "live", ...extra,
  } as InvestigationEvent;
}

describe("describeActivity", () => {
  it("names the provider and the message, and says whether it was received", () => {
    const opened = describeActivity(event("connector.message_received", { connector: "gmail", subject: "PO-77410 delayed", result: "case_opened", caseId: "INV-3001" }))!;
    expect(opened).toMatchObject({ source: "Gmail", subject: "PO-77410 delayed", tone: "good", link: { href: "/investigations/INV-3001", label: "INV-3001" } });
    expect(opened.text).toMatch(/^Received/);

    const dup = describeActivity(event("connector.message_received", { connector: "gmail", subject: "Re: PO", result: "already_received" }))!;
    expect(dup.text).toMatch(/^Skipped. This message was already received/);

    const ask = describeActivity(event("connector.message_received", { connector: "gmail", subject: "Late fabric", result: "needs_information" }))!;
    expect(ask).toMatchObject({ tone: "wait", link: { href: "/review#information" } });
  });

  it("summarizes checks in plain words and hides check-started noise", () => {
    expect(describeActivity(event("connector.poll_started", { connector: "gmail" }))).toBeNull();
    expect(describeActivity(event("connector.poll_completed", { connector: "gmail", messages: 0, label: "Suppliers" }))!.text).toBe(
      'Checked. No new mail in "Suppliers".',
    );
    expect(
      describeActivity(event("connector.poll_completed", { connector: "gmail", messages: 3, signalsIngested: 2, signalsDuplicate: 1, label: "Suppliers" }))!.text,
    ).toBe('Checked. Found 3 new messages in "Suppliers": 2 received, 1 already received.');
    expect(describeActivity(event("connector.poll_completed", { connector: "gmail", labelFound: false, label: "Suppliers" }))!.tone).toBe("bad");
    const failed = describeActivity(event("connector.poll_failed", { connector: "zoho_inventory" }, { status: "failed", errorClass: "authorization_denied" }))!;
    expect(failed).toMatchObject({ source: "Zoho Inventory", tone: "bad" });
    expect(failed.text).toMatch(/Reconnect the account/);
  });
});
