import { describe, expect, it } from "vitest";
import type { AiQueryRow, AssistantRepository } from "./assistant-types";
import { TENANT_A, TENANT_B } from "./contract";
import { ForeignKeyViolationError } from "./types";

export interface AssistantHarness {
  assistant: AssistantRepository;
  /** Creates the tenant and a user `USR-OWNER` in it. */
  ensureTenantWithUser: (tenantId: string) => Promise<void>;
  close?: () => Promise<void>;
}

export function makeQuery(tenantId: string, id: string, overrides: Partial<AiQueryRow> = {}): AiQueryRow {
  return {
    tenantId,
    id,
    userId: "USR-OWNER",
    question: "Which orders are at risk?",
    status: "answered",
    failureCode: null,
    result: {
      answer: "Two orders are at risk.",
      citations: [{ kind: "aggregate", id: "d1", label: "Overview metrics", href: null }],
      chart: null,
      tableId: "d1",
      datasets: [
        {
          id: "d1",
          tool: "overview_metrics",
          title: "Overview metrics",
          columns: [{ key: "metric", label: "Metric", kind: "text" }, { key: "value", label: "Value", kind: "number" }],
          rows: [{ metric: "Orders at risk", value: 2 }],
          truncated: false,
          sources: [{ kind: "aggregate", id: "d1", label: "Overview metrics", href: null }],
        },
      ],
      followUps: [],
      notes: [],
    },
    toolNames: ["overview_metrics"],
    provider: "openai",
    model: "test-model",
    inputTokens: 120,
    outputTokens: 40,
    durationMs: 900,
    createdAt: "2026-10-24T09:00:00.000Z",
    ...overrides,
  };
}

export function describeAssistantContract(name: string, factory: () => Promise<AssistantHarness>) {
  describe(`assistant contract (${name})`, () => {
    it("defaults AI to off and stores the opt-in per organization", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.ensureTenantWithUser(TENANT_B);
      expect(await h.assistant.getSettings(TENANT_A)).toBeNull();
      await h.assistant.saveSettings({ tenantId: TENANT_A, enabled: true, updatedBy: "USR-OWNER", updatedAt: "2026-10-24T09:00:00.000Z" });
      expect((await h.assistant.getSettings(TENANT_A))?.enabled).toBe(true);
      expect(await h.assistant.getSettings(TENANT_B)).toBeNull();
      await h.assistant.saveSettings({ tenantId: TENANT_A, enabled: false, updatedBy: "USR-OWNER", updatedAt: "2026-10-24T10:00:00.000Z" });
      expect((await h.assistant.getSettings(TENANT_A))?.enabled).toBe(false);
      await h.close?.();
    });

    it("stores questions, filters by member and isolates organizations", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.ensureTenantWithUser(TENANT_B);
      await h.assistant.insertQuery(makeQuery(TENANT_A, "AIQ-1"));
      await h.assistant.insertQuery(
        makeQuery(TENANT_A, "AIQ-2", { status: "failed", failureCode: "timeout", result: null, createdAt: "2026-10-24T09:05:00.000Z" }),
      );
      await h.assistant.insertQuery(makeQuery(TENANT_B, "AIQ-3"));

      const a = await h.assistant.listQueries(TENANT_A, { limit: 10 });
      expect(a.map((q) => q.id)).toEqual(["AIQ-2", "AIQ-1"]);
      expect(a[1]?.result?.datasets[0]?.rows[0]).toEqual({ metric: "Orders at risk", value: 2 });
      expect(a[1]?.toolNames).toEqual(["overview_metrics"]);
      expect(a[0]?.failureCode).toBe("timeout");
      expect(await h.assistant.listQueries(TENANT_A, { userId: "USR-OTHER", limit: 10 })).toEqual([]);
      expect((await h.assistant.listQueries(TENANT_A, { userId: "USR-OWNER", limit: 10 })).length).toBe(2);
      expect(await h.assistant.getQuery(TENANT_B, "AIQ-1")).toBeNull();
      expect((await h.assistant.getQuery(TENANT_A, "AIQ-1"))?.question).toBe("Which orders are at risk?");
      await h.close?.();
    });

    it("rejects a question from a user outside the organization", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await expect(h.assistant.insertQuery(makeQuery(TENANT_A, "AIQ-9", { userId: "USR-NOBODY" }))).rejects.toBeInstanceOf(
        ForeignKeyViolationError,
      );
      await h.close?.();
    });
  });
}
