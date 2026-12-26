import { describe, expect, it, vi } from "vitest";
import type { ChatModel } from "@/lib/ai/chat";
import { InMemoryGovernanceRepository } from "@/lib/store/memory-governance";
import { InMemoryAssistantRepository } from "@/lib/store/memory-assistant";
import { InMemorySignalRepository, MemoryDb } from "@/lib/store/memory";
import { askAssistant, setAiEnabled, type AssistantServiceDeps } from "./service";

const TENANT = "org-a";
const OTHER = "org-b";

async function setup(model: ChatModel | null) {
  const db = new MemoryDb();
  const signals = new InMemorySignalRepository(db);
  const governance = new InMemoryGovernanceRepository(db);
  for (const t of [TENANT, OTHER]) {
    await signals.ensureTenant(t, t);
    await governance.upsertUser({
      tenantId: t, id: "USR-1", email: `m@${t}.test`, displayName: "M", role: "manager", passwordHash: null, googleSub: `sub-${t}`,
      disabledAt: null, createdAt: "2026-10-24T08:00:00.000Z", dataMode: "live",
    });
  }
  const assistant = new InMemoryAssistantRepository(db);
  const deps: AssistantServiceDeps = {
    assistant,
    signals,
    model,
    tools: {
      tenantId: TENANT,
      reader: {} as never,
      investigations: { listCases: async () => [] },
      signals: { listSignals: async () => [] },
      governance: { closedSignalIds: async () => [] },
      now: new Date("2026-10-24T09:00:00.000Z"),
      mcp: { tenantId: TENANT, reader: {} as never, integrations: {} as never, signals: {} as never, timeoutMs: 2_000 },
      actorId: "test-user",
    },
    now: () => new Date("2026-10-24T09:00:00.000Z"),
    newId: () => "AIQ-1",
  };
  return { deps, assistant, signals };
}

function model(): ChatModel {
  return {
    provider: "openai",
    model: "test-model",
    label: "test",
    remote: true,
    turn: vi
      .fn()
      .mockResolvedValueOnce({ kind: "tool_calls", content: null, calls: [{ id: "c1", name: "overview_metrics", arguments: "{}" }], usage: { inputTokens: 5, outputTokens: 2 } })
      .mockResolvedValueOnce({
        kind: "final",
        text: JSON.stringify({ answer: "No orders are at risk.", citations: ["d1"], chart: { type: "bar", dataset: "d1", x: "metric", y: "value" }, table: "d1", follow_ups: [] }),
        usage: { inputTokens: 7, outputTokens: 3 },
      }),
  };
}

const member = { tenantId: TENANT, userId: "USR-1" };

describe("askAssistant", () => {
  it("refuses without calling a model when AI is not configured on the server", async () => {
    const { deps } = await setup(null);
    expect(await askAssistant(deps, member, "Which orders are at risk?")).toEqual({ ok: false, failure: "not_configured" });
  });

  it("sends nothing to the model until the organization opts in", async () => {
    const m = model();
    const { deps, assistant } = await setup(m);
    expect(await askAssistant(deps, member, "Which orders are at risk?")).toEqual({ ok: false, failure: "disabled" });
    expect(m.turn).not.toHaveBeenCalled();
    expect(await assistant.listQueries(TENANT, { limit: 5 })).toEqual([]);
  });

  it("the opt-in is per organization", async () => {
    const m = model();
    const { deps } = await setup(m);
    await setAiEnabled(deps, { tenantId: OTHER, userId: "USR-1" }, true);
    expect(await askAssistant(deps, member, "Which orders are at risk?")).toEqual({ ok: false, failure: "disabled" });
    expect(m.turn).not.toHaveBeenCalled();
  });

  it("answers, stores the question for the member and records an audit event", async () => {
    const { deps, assistant, signals } = await setup(model());
    await setAiEnabled(deps, member, true);
    const result = await askAssistant(deps, member, "Which orders are at risk?");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.view.status).toBe("answered");
    expect(result.view.result?.chart).toEqual({ type: "bar", datasetId: "d1", x: "metric", y: "value" });
    expect(result.view.inputTokens).toBe(12);

    const stored = await assistant.listQueries(TENANT, { userId: "USR-1", limit: 5 });
    expect(stored.map((q) => q.id)).toEqual(["AIQ-1"]);
    expect(await assistant.listQueries(OTHER, { limit: 5 })).toEqual([]);

    const events = await signals.listEvents(TENANT, { limit: 10 });
    const event = events.find((e) => e.type === "assistant.answered");
    expect(event).toMatchObject({ stage: "assistant", status: "completed" });
    expect(JSON.stringify(event?.metadata)).not.toContain("Which orders");
  });

  it("refuses tool deps scoped to another organization", async () => {
    const { deps } = await setup(model());
    await expect(askAssistant(deps, { tenantId: OTHER, userId: "USR-1" }, "Which orders are at risk?")).rejects.toThrow(/scoped/);
  });
});
