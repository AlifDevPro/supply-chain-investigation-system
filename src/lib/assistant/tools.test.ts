import { describe, expect, it } from "vitest";
import { memoryRuntime, TEST_NOW } from "@/test/memory-runtime";
import { datasetSchema } from "./types";
import { ASSISTANT_TOOL_NAMES, runAssistantTool, ToolArgumentError, UnknownToolError, type AssistantToolDeps } from "./tools";

async function depsFor(tenantId: string, dataTenant = tenantId): Promise<AssistantToolDeps> {
  const rt = await memoryRuntime(dataTenant);
  if (tenantId !== dataTenant) await rt.repo.ensureTenant(tenantId, tenantId);
  return {
    tenantId, reader: rt.reader, investigations: rt.investigations, signals: rt.repo, governance: rt.governance, now: TEST_NOW,
    mcp: { tenantId, reader: rt.reader, integrations: rt.integrations, signals: rt.repo, timeoutMs: 2_000 }, actorId: "test-user",
  };
}

describe("assistant tools", () => {
  it("reads purchase order lines from the organization's records", async () => {
    const deps = await depsFor("org-a");
    const d = await runAssistantTool("get_purchase_order", JSON.stringify({ purchaseOrderId: "PO-77210" }), deps);
    expect(d.tool).toBe("get_purchase_order");
    expect(d.rows.length).toBeGreaterThan(0);
    expect(d.sources[0]).toMatchObject({ kind: "purchase_order", id: "PO-77210" });
    expect(datasetSchema.safeParse({ ...d, id: "d1" }).success).toBe(true);
    expect(await deps.mcp.integrations.listToolCalls("org-a", { limit: 10 })).toMatchObject([
      { toolName: "get_purchase_order", status: "completed", actorKind: "session", actorId: "test-user" },
    ]);
  });

  it("never reads another organization's records", async () => {
    const deps = await depsFor("org-b", "org-a");
    const d = await runAssistantTool("get_purchase_order", JSON.stringify({ purchaseOrderId: "PO-77210" }), deps);
    expect(d.rows).toEqual([]);
    expect(d.sources).toEqual([]);
    expect(await deps.mcp.integrations.listToolCalls("org-b", { limit: 10 })).toMatchObject([
      { tenantId: "org-b", toolName: "get_purchase_order", actorId: "test-user" },
    ]);
    expect(await deps.mcp.integrations.listToolCalls("org-a", { limit: 10 })).toEqual([]);
  });

  it("every allowlisted tool returns a valid, capped dataset", async () => {
    const deps = await depsFor("org-a");
    const args: Record<string, unknown> = {
      list_investigations: { state: "any", severity: "any" },
      get_purchase_order: { purchaseOrderId: "PO-77210" },
      get_shipments_for_po: { purchaseOrderId: "PO-77120" },
      get_shipment: { shipmentId: "SHP-30871" },
      get_inventory_balance: { materialId: "MAT-NAVY" },
      search_quality_by_lot: { lot: "LOT-1" },
      get_inventory_reservations: { materialId: "MAT-NAVY", locationId: "LOC-1" },
      get_production_requirements: { materialId: "MAT-NAVY", from: "2026-10-01", to: "2026-12-31" },
    };
    for (const name of ASSISTANT_TOOL_NAMES) {
      const d = await runAssistantTool(name, JSON.stringify(args[name] ?? {}), deps);
      const parsed = datasetSchema.safeParse({ ...d, id: "d1", sources: d.sources.map((s) => (s.id ? s : { ...s, id: "d1" })) });
      expect(parsed.success, name).toBe(true);
    }
  });

  it("rejects unknown tools, extra arguments and malformed JSON", async () => {
    const deps = await depsFor("org-a");
    await expect(runAssistantTool("delete_cases", "{}", deps)).rejects.toBeInstanceOf(UnknownToolError);
    await expect(runAssistantTool("overview_metrics", '{"tenantId":"org-b"}', deps)).rejects.toBeInstanceOf(ToolArgumentError);
    await expect(runAssistantTool("get_shipment", "{not json", deps)).rejects.toBeInstanceOf(ToolArgumentError);
    await expect(
      runAssistantTool("get_production_requirements", JSON.stringify({ materialId: "M", from: "yesterday", to: "2026-12-31" }), deps),
    ).rejects.toBeInstanceOf(ToolArgumentError);
  });
});
