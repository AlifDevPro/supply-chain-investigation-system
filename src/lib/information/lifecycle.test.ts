import { describe, expect, it } from "vitest";
import { processSignal, type Clock } from "@/lib/ingestion/pipeline";
import { makeRaw } from "@/lib/ingestion/test-helpers";
import { investigateSignal, reinvestigateCase, type InvestigationDeps } from "@/lib/investigation/run";
import { NOW, seededReader, TENANT } from "@/lib/investigation/test-helpers";
import { InMemoryInformationRequestRepository } from "@/lib/store/memory-information";
import { InMemoryInvestigationRepository, InMemorySignalRepository, MemoryDb } from "@/lib/store/memory";
import { InMemoryGovernanceRepository } from "@/lib/store/memory-governance";
import type { SessionUser } from "@/lib/auth/session";
import { dismissInformationRequest, InformationRequestNotDismissableError } from "./dismiss";
import { answerInformationRequest, InformationRequestClosedError, InformationRequestNotFoundError, processSavedInformationAnswer, saveInformationAnswer } from "./answer";

function clock(): Clock {
  let ms = 0;
  return { now: () => new Date(NOW.getTime() + ms * 1000), monotonicMs: () => (ms += 1) };
}

const ACTOR = { userId: "USR-1", displayName: "Rina (procurement)" };

async function setup() {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  const investigations = new InMemoryInvestigationRepository(db);
  const requests = new InMemoryInformationRequestRepository(db);
  await signals.ensureTenant(TENANT, "A");
  await signals.ensureTenant("tenant-b", "B");
  db.users.push({
    tenantId: TENANT, id: ACTOR.userId, email: "rina@example.com", displayName: ACTOR.displayName, role: "procurement",
    passwordHash: null, googleSub: null, disabledAt: null, createdAt: NOW.toISOString(), dataMode: "synthetic",
  });
  const c = clock();
  const deps: InvestigationDeps = { signals, investigations, reader: seededReader(), clock: c, information: { requests } };
  const caseIndex = { openCases: () => investigations.openCaseReferences(TENANT) };
  const pipeline = { repo: signals, caseIndex, clock: c };
  const ingest = async (overrides: Parameters<typeof makeRaw>[0]) => (await processSignal(TENANT, makeRaw(overrides), pipeline)).signalId;
  const dismissDeps = { requests, governance: new InMemoryGovernanceRepository(db), investigations, clock: c };
  return { db, deps, requests, investigations, ingest, dismissDeps, answerDeps: { requests, pipeline, investigation: deps } };
}

const VAGUE_DELAY = { label: "Navy fabric shipment delayed by a week", references: undefined, quantity: undefined, sourceRecordId: "msg-vague" };

describe("information requests", () => {
  it("asks the team specific questions when a delay email names no order, supplier or quantity", async () => {
    const { deps, requests, ingest, db } = await setup();
    const id = await ingest(VAGUE_DELAY);
    expect(await investigateSignal(TENANT, id, deps)).toMatchObject({ status: "held" });

    const open = await requests.findOpen(TENANT, { signalId: id });
    expect(open?.questions.map((q) => q.key)).toEqual(["purchase_order_missing", "supplier_unknown", "quantity_missing"]);
    expect(open).toMatchObject({ status: "open", caseId: null, phrasedBy: "rules", ruleVersion: "info-gaps.v1" });
    const requested = db.events.find((e) => e.type === "information.requested");
    expect(requested).toMatchObject({ signalId: id, caseId: null, status: "waiting", stage: "review" });
    expect(requested?.metadata).toMatchObject({ requestId: open?.id, questions: 3 });
  });

  it("asks what happened when an email reports no recognizable problem, and does not ask about other held records", async () => {
    const { deps, requests, ingest } = await setup();
    const id = await ingest({ label: "Monthly price list attached", references: undefined, quantity: undefined, sourceRecordId: "msg-prices" });
    expect(await investigateSignal(TENANT, id, deps)).toMatchObject({ status: "held" });
    expect((await requests.findOpen(TENANT, { signalId: id }))?.questions.map((q) => q.key)).toEqual(["relevance_unclear"]);

    const erp = await ingest({ sourceType: "erp_purchase_order", label: "Monthly price list attached", references: undefined, quantity: undefined, sourceRecordId: "erp-prices" });
    expect(await investigateSignal(TENANT, erp, deps)).toMatchObject({ status: "held" });
    expect(await requests.findOpen(TENANT, { signalId: erp })).toBeNull();
  });

  it("lets a reviewer mark a held message as not supply-related, recording the decision", async () => {
    const { deps, requests, ingest, db, dismissDeps } = await setup();
    const id = await ingest({ label: "Monthly price list attached", references: undefined, quantity: undefined, sourceRecordId: "msg-prices" });
    await investigateSignal(TENANT, id, deps);
    const request = (await requests.findOpen(TENANT, { signalId: id }))!;
    const reviewer: SessionUser = { userId: ACTOR.userId, tenantId: TENANT, role: "procurement", displayName: ACTOR.displayName, email: "rina@example.com" } as SessionUser;

    await expect(dismissInformationRequest(dismissDeps, TENANT, request.id, { ...reviewer, role: "viewer" } as unknown as SessionUser, "x")).rejects.toThrow();
    expect((await requests.get(TENANT, request.id))?.status).toBe("open");
    await expect(dismissInformationRequest(dismissDeps, "tenant-b", request.id, reviewer, "x")).rejects.toBeInstanceOf(InformationRequestNotFoundError);

    await dismissInformationRequest(dismissDeps, TENANT, request.id, reviewer, "Marked not supply-related.");
    expect(await requests.get(TENANT, request.id)).toMatchObject({ status: "closed", closedReason: "dismissed" });
    expect(await dismissDeps.governance.closedSignalIds(TENANT)).toContain(id);
    expect(db.events.find((e) => e.type === "information.closed" && e.metadata.reason === "dismissed")).toMatchObject({ signalId: id });
    await expect(dismissInformationRequest(dismissDeps, TENANT, request.id, reviewer, "x")).rejects.toBeInstanceOf(InformationRequestClosedError);
  });

  it("does not dismiss a question that belongs to an investigation", async () => {
    const { deps, requests, ingest, dismissDeps } = await setup();
    const id = await ingest({ label: "PO-99999 delayed four days", references: { purchaseOrder: "PO-99999" }, quantity: { value: 300, unit: "m" }, sourceRecordId: "msg-missing-po" });
    const outcome = await investigateSignal(TENANT, id, deps);
    const request = (await requests.findOpen(TENANT, { caseId: outcome.caseId! }))!;
    const reviewer = { userId: ACTOR.userId, tenantId: TENANT, role: "procurement", displayName: ACTOR.displayName, email: "rina@example.com" } as SessionUser;
    await expect(dismissInformationRequest(dismissDeps, TENANT, request.id, reviewer, "x")).rejects.toBeInstanceOf(InformationRequestNotDismissableError);
    expect((await requests.get(TENANT, request.id))?.status).toBe("open");
  });

  it("turns an answer into a reported signal, opens the case, links the answer and re-runs it", async () => {
    const { deps, requests, investigations, ingest, db, answerDeps } = await setup();
    const id = await ingest(VAGUE_DELAY);
    await investigateSignal(TENANT, id, deps);
    const request = (await requests.findOpen(TENANT, { signalId: id }))!;

    const result = await answerInformationRequest(answerDeps, TENANT, request.id, {
      purchaseOrder: "PO-77210",
      material: "TR-5502",
      supplier: "Delta Trims",
      quantity: { value: 1200, unit: "m" },
    }, ACTOR);

    expect(result.caseId).toMatch(/^INV-/);
    expect(result.investigation).toMatchObject({ status: "updated", caseId: result.caseId });
    const detail = await investigations.getCase(TENANT, result.caseId!);
    expect(detail?.links.map((l) => l.linkReason).sort()).toEqual(["information_answer", "operator_opened"]);
    expect(detail?.latest?.evidence.some((e) => e.sourceRecordId.startsWith("PO-77210"))).toBe(true);
    const answerEvidence = detail?.latest?.evidence.find((e) => e.title.includes(`Team answer to ${request.id}`));
    expect(answerEvidence?.verificationStatus).toBe("reported");

    const stored = await requests.get(TENANT, request.id);
    expect(stored).toMatchObject({ status: "answered", answeredBy: ACTOR.userId, resultCaseId: result.caseId, answerSignalId: result.answerSignalId });
    expect(db.events.find((e) => e.type === "information.provided")).toMatchObject({ status: "completed", caseId: result.caseId });
    // The records now confirm the order, line and material, so nothing else is asked.
    expect(await requests.countOpen(TENANT)).toBe(0);

    await expect(answerInformationRequest(answerDeps, TENANT, request.id, { note: "again" }, ACTOR)).rejects.toBeInstanceOf(InformationRequestClosedError);
  });

  it("confirms the answer save before running signal processing and investigation work", async () => {
    const { deps, requests, ingest, answerDeps, db } = await setup();
    const id = await ingest(VAGUE_DELAY);
    await investigateSignal(TENANT, id, deps);
    const request = (await requests.findOpen(TENANT, { signalId: id }))!;

    const saved = await saveInformationAnswer(answerDeps, TENANT, request.id, { note: "Supplier says the delivery is delayed." }, ACTOR);
    expect(await requests.get(TENANT, request.id)).toMatchObject({ status: "answered", answer: { note: "Supplier says the delivery is delayed." } });
    expect(db.events.some((event) => event.type === "information.provided" && event.metadata.requestId === request.id)).toBe(false);

    const result = await processSavedInformationAnswer(answerDeps, TENANT, saved);
    expect(result.caseId).toMatch(/^INV-/);
    expect(db.events.find((event) => event.type === "information.provided" && event.metadata.requestId === request.id)).toMatchObject({ status: "completed" });
  });

  it("asks about a purchase order that is not in the records, once per case", async () => {
    const { deps, requests, ingest, db } = await setup();
    const id = await ingest({ label: "PO-99999 delayed four days", references: { purchaseOrder: "PO-99999" }, quantity: { value: 300, unit: "m" }, sourceRecordId: "msg-missing-po" });
    const outcome = await investigateSignal(TENANT, id, deps);
    expect(outcome.status).toBe("created");

    const open = await requests.findOpen(TENANT, { caseId: outcome.caseId! });
    expect(open?.questions.map((q) => [q.key, q.subject])).toEqual([["purchase_order_not_found", "PO-99999"], ["supplier_unknown", null]]);

    await reinvestigateCase(TENANT, outcome.caseId!, deps);
    expect(await requests.list(TENANT, { limit: 10 })).toHaveLength(1);
    expect(db.events.filter((e) => e.type === "information.requested")).toHaveLength(1);
  });

  it("refuses an answer from another organization", async () => {
    const { deps, requests, ingest, answerDeps } = await setup();
    const id = await ingest(VAGUE_DELAY);
    await investigateSignal(TENANT, id, deps);
    const request = (await requests.findOpen(TENANT, { signalId: id }))!;
    await expect(answerInformationRequest(answerDeps, "tenant-b", request.id, { note: "hi" }, ACTOR)).rejects.toBeInstanceOf(InformationRequestNotFoundError);
    expect((await requests.get(TENANT, request.id))?.status).toBe("open");
  });
});
