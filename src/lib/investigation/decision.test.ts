import { describe, expect, it, vi } from "vitest";
import { syntheticBusinessDataset } from "@/test/seed-records";
import { classifySupplyRelevance } from "@/lib/ai/classify";
import type { AiProvider } from "@/lib/ai/provider";
import { caseSignal, NOW, seededReader, TENANT } from "./test-helpers";
import { investigateSignals } from "./investigate";
import { summarizeDecision } from "./decision";

function investigate(reader = seededReader()) {
  const signal = caseSignal("SIG-1", {
    label: "PO-77410 will arrive four days late",
    references: { purchaseOrder: "PO-77410", material: "NV-4410" },
  });
  return investigateSignals({ tenantId: TENANT, caseId: "C", runId: "R", signals: [signal], reader, now: NOW, monotonicMs: () => 0 });
}

function ai(text: string) {
  const generateJson = vi.fn(async () => ({ text, usage: { inputTokens: null, outputTokens: null } }));
  const provider: AiProvider = { kind: "openai", remote: true, label: "test", model: "test", generateJson };
  return { provider, timeoutMs: 500, maxRetries: 0, generateJson };
}

describe("decision support", () => {
  it("keeps matching open orders as leads and never counts their committed quantity as available coverage", async () => {
    const reader = seededReader();
    const data = syntheticBusinessDataset(NOW);
    const line = data.poLines.find(l => l.purchaseOrderId === "PO-77410")!;
    for (const id of ["yards", "late", "held", "wrong", "elsewhere", "same", "partial", "full"]) {
      data.purchaseOrders.push({ id, supplierId: id === "same" ? "SUP-103" : "SUP-101", status: id === "held" ? "cancelled" : "open" });
      data.poLines.push({ ...line, purchaseOrderId: id, quantity: id === "full" ? 9000 : id === "partial" ? 500 : 1000,
        unit: id === "yards" ? "yd" : id === "wrong" ? "kg" : "m",
        promisedDate: id === "late" ? "2026-10-30" : "2026-10-27",
        destinationLocationId: id === "elsewhere" ? "FAC-2" : "FAC-1" });
    }
    reader.load(TENANT, data, NOW.toISOString());
    const { decision, analysis } = await investigate(reader);
    expect(analysis.shortage?.deficit).toBe(5700);
    expect(decision.options.map(o => [o.purchaseOrderId, o.coverage, o.remaining])).toEqual([
      ["full", null, null], ["partial", null, null], ["yards", null, null],
    ]);
    expect(decision.action).toContain("uncommitted");
    expect(decision.action).toContain("arrival date and price");
  });

  it("shows leads without inventing a production deadline or coverage", async () => {
    const reader = seededReader();
    const data = syntheticBusinessDataset(NOW);
    data.requirements = [];
    data.purchaseOrders.push({ id: "ALT", status: "open", supplierId: "SUP-101" });
    data.poLines.push({ ...data.poLines.find(l => l.purchaseOrderId === "PO-77410")!, purchaseOrderId: "ALT" });
    reader.load(TENANT, data, NOW.toISOString());
    const { decision } = await investigate(reader);
    expect(decision.deadline).toBeNull();
    expect(decision.options[0]).toMatchObject({ purchaseOrderId: "ALT", coverage: null, remaining: null });
  });

  it("keeps the gap and split delivery option when the alternate lookup fails", async () => {
    const reader = seededReader();
    vi.spyOn(reader, "alternateLines").mockRejectedValue(new Error("offline"));
    const { decision } = await investigate(reader);
    expect(decision.search).toBe("unavailable");
    expect(decision.action).toContain("split delivery");
  });

  it("requires tenant permission before either remote call", async () => {
    const { decision, analysis } = await investigate();
    const config = ai("{}");
    const remoteAllowed = vi.fn(async () => false);
    expect(await classifySupplyRelevance("private", config.provider, 100, remoteAllowed)).toBeNull();
    expect((await summarizeDecision(decision, analysis, TENANT, { ai: config, remoteAllowed })).summarySource).toBe("disabled");
    expect(remoteAllowed).toHaveBeenCalledWith(TENANT);
    expect(config.generateJson).not.toHaveBeenCalled();
  });

  it("accepts only current claim references and preserves the recommendation", async () => {
    const { decision, analysis } = await investigate();
    const summarize = (text: string) => summarizeDecision(decision, analysis, TENANT, { ai: ai(text), remoteAllowed: async () => true });
    expect(await summarize('{"indices":[1],"gap":0}')).toMatchObject({ action: decision.action, highlights: [analysis.claims[1]!.id], summarySource: "openai" });
    for (const text of ['{"indices":[23],"gap":0}', '{"indices":[0,0],"gap":0}', '{"indices":[0],"gap":0,"approve":true}', 'invalid']) {
      expect(await summarize(text)).toEqual({ ...decision, summarySource: "unavailable" });
    }
  });

  it("accepts only a strict classifier response", async () => {
    const classify = (text: string) => classifySupplyRelevance("message", ai(text).provider, 100, async () => true);
    expect(await classify('{"relevant":true}')).toBe(true);
    expect(await classify('{"relevant":false}')).toBe(false);
    expect(await classify('{"relevant":false,"ignore":true}')).toBeNull();
    await expect(classifySupplyRelevance("message", ai("invalid").provider, 100, async () => true, true))
      .rejects.toThrow("Inbox classification unavailable");
  });
});
