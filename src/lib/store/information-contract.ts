import { describe, expect, it } from "vitest";
import type { InformationRequestRepository, InformationRequestRow } from "./information-types";
import { UniqueViolationError } from "./types";

export const INFO_TENANT_A = "tenant-info-a";
export const INFO_TENANT_B = "tenant-info-b";
const AT = "2026-10-24T09:00:00.000Z";

export function makeRequest(id: string, tenantId: string, overrides: Partial<InformationRequestRow> = {}): InformationRequestRow {
  return {
    tenantId,
    id,
    caseId: null,
    signalId: "SIG-1",
    status: "open",
    questions: [{ key: "purchase_order_missing", field: "purchaseOrder", subject: null, text: "Which purchase order?", why: "Needed." }],
    ruleVersion: "info-gaps.v1",
    phrasedBy: "rules",
    model: null,
    answer: null,
    answeredBy: null,
    answeredByName: null,
    answeredAt: null,
    answerSignalId: null,
    resultCaseId: null,
    closedReason: null,
    createdAt: AT,
    updatedAt: AT,
    ...overrides,
  };
}

/**
 * Behaviour both stores must share. `seed(tenant, signalId)` creates the tenant, user `USR-OWNER`, the signal
 * (signal ids are unique across tenants) and case `INV-1` in that tenant.
 */
export function describeInformationContract(
  name: string,
  factory: () => Promise<{
    requests: InformationRequestRepository;
    seed: (tenantId: string, signalId: string) => Promise<void>;
    close?: () => Promise<void>;
  }>,
) {
  describe(`InformationRequestRepository (${name})`, () => {
    it("keeps one open request per target and scopes every read to the tenant", async () => {
      const { requests, seed, close } = await factory();
      await seed(INFO_TENANT_A, "SIG-1");
      await seed(INFO_TENANT_B, "SIG-2");
      await requests.insert(makeRequest("IR-1", INFO_TENANT_A));
      await expect(requests.insert(makeRequest("IR-2", INFO_TENANT_A))).rejects.toBeInstanceOf(UniqueViolationError);
      await requests.insert(makeRequest("IR-3", INFO_TENANT_A, { signalId: null, caseId: "INV-1" }));
      await requests.insert(makeRequest("IR-1", INFO_TENANT_B, { signalId: "SIG-2" }));

      expect((await requests.findOpen(INFO_TENANT_A, { signalId: "SIG-1" }))?.id).toBe("IR-1");
      expect((await requests.findOpen(INFO_TENANT_A, { caseId: "INV-1" }))?.id).toBe("IR-3");
      expect(await requests.countOpen(INFO_TENANT_A)).toBe(2);
      expect((await requests.list(INFO_TENANT_B, { limit: 10 })).map((r) => r.tenantId)).toEqual([INFO_TENANT_B]);
      expect(await requests.get(INFO_TENANT_B, "IR-3")).toBeNull();
      await close?.();
    });

    it("answers or closes an open request exactly once", async () => {
      const { requests, seed, close } = await factory();
      await seed(INFO_TENANT_A, "SIG-1");
      await requests.insert(makeRequest("IR-1", INFO_TENANT_A));
      const answer = { answer: { purchaseOrder: "PO-77210" }, answeredBy: "USR-OWNER", answeredByName: "Owner", at: AT };
      expect(await requests.markAnswered(INFO_TENANT_A, "IR-1", answer)).toBe(true);
      expect(await requests.markAnswered(INFO_TENANT_A, "IR-1", answer)).toBe(false);
      expect(await requests.close(INFO_TENANT_A, "IR-1", "superseded", AT)).toBe(false);
      await requests.recordResult(INFO_TENANT_A, "IR-1", { answerSignalId: "SIG-1", resultCaseId: "INV-1", at: AT });
      expect(await requests.get(INFO_TENANT_A, "IR-1")).toMatchObject({
        status: "answered", answer: { purchaseOrder: "PO-77210" }, answeredBy: "USR-OWNER", answerSignalId: "SIG-1", resultCaseId: "INV-1",
      });

      // After an answer, the same target can be asked again.
      await requests.insert(makeRequest("IR-2", INFO_TENANT_A));
      expect(await requests.close(INFO_TENANT_A, "IR-2", "no_longer_needed", AT)).toBe(true);
      expect(await requests.get(INFO_TENANT_A, "IR-2")).toMatchObject({ status: "closed", closedReason: "no_longer_needed" });
      expect(await requests.countOpen(INFO_TENANT_A)).toBe(0);
      await close?.();
    });

    it("rejects a request for a signal of another tenant", async () => {
      const { requests, seed, close } = await factory();
      await seed(INFO_TENANT_A, "SIG-1");
      await seed(INFO_TENANT_B, "SIG-2");
      await expect(requests.insert(makeRequest("IR-9", INFO_TENANT_B, { signalId: "SIG-1" }))).rejects.toThrow();
      await close?.();
    });
  });
}
