import { describe, expect, it } from "vitest";
import type { ConnectionRow } from "@/lib/store/connection-types";
import type { ConnectorRunRow } from "@/lib/store/integration-types";
import type { SyncOptions, SyncResult } from "./connections";
import { isDue, newSchedulerMemory, runScheduledChecks } from "./scheduler";

const NOW = new Date("2026-10-24T10:00:00.000Z");
const MINUTE = 60_000;

function conn(id: string, extra: Partial<ConnectionRow> = {}): ConnectionRow {
  return {
    tenantId: "tenant-a",
    id,
    provider: "gmail",
    accountLabel: "ops@factory.example",
    status: "active",
    scopes: [],
    region: null,
    settings: {},
    credentialSource: "platform",
    tokenCiphertext: "v1.x",
    keyVersion: 1,
    tokenExpiresAt: null,
    syncCursor: null,
    lastSyncAt: null,
    lastErrorClass: null,
    createdBy: "USR-1",
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    revokedAt: null,
    ...extra,
  };
}

const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

function run(status: ConnectorRunRow["status"]): ConnectorRunRow {
  return {
    tenantId: "tenant-a", id: "RUN-1", connectorId: "gmail", connectionId: "c", status, httpStatusClass: null, signalsIngested: 0,
    errorClass: null, durationMs: 1, actorUserId: null, metadata: {}, at: NOW.toISOString(), dataMode: "live",
  };
}

describe("isDue", () => {
  it("checks never-checked connections, waits one interval otherwise, and backs off after a failure", () => {
    expect(isDue(conn("a"), NOW, MINUTE)).toBe(true);
    expect(isDue(conn("a", { lastSyncAt: ago(30_000) }), NOW, MINUTE)).toBe(false);
    expect(isDue(conn("a", { lastSyncAt: ago(58_000) }), NOW, MINUTE)).toBe(true);
    expect(isDue(conn("a", { status: "error", lastSyncAt: ago(2 * MINUTE) }), NOW, MINUTE)).toBe(false);
    expect(isDue(conn("a", { status: "error", lastSyncAt: ago(10 * MINUTE) }), NOW, MINUTE)).toBe(true);
    expect(isDue(conn("a", { status: "revoked" }), NOW, MINUTE)).toBe(false);
  });

  it("checks Gmail every second but Zoho Inventory at most every 90 seconds", () => {
    const SECOND = 1_000;
    expect(isDue(conn("a", { lastSyncAt: ago(SECOND) }), NOW, SECOND)).toBe(true);
    expect(isDue(conn("a", { lastSyncAt: ago(500) }), NOW, SECOND)).toBe(false);
    const zoho = (ms: number) => conn("z", { provider: "zoho_inventory", lastSyncAt: ago(ms) });
    expect(isDue(zoho(SECOND), NOW, SECOND)).toBe(false);
    expect(isDue(zoho(60_000), NOW, SECOND)).toBe(false);
    expect(isDue(zoho(90_000), NOW, SECOND)).toBe(true);
    expect(isDue(conn("a", { status: "error", lastSyncAt: ago(30 * SECOND) }), NOW, SECOND)).toBe(false);
    expect(isDue(conn("a", { status: "error", lastSyncAt: ago(5 * MINUTE) }), NOW, SECOND)).toBe(true);
  });
});

describe("runScheduledChecks", () => {
  function harness(rows: ConnectionRow[], labelFound = true, fail: string | null = null) {
    const synced: string[] = [];
    const decisions: boolean[] = [];
    return {
      synced,
      decisions,
      deps: {
        listConnections: async () => rows,
        sync: async (row: ConnectionRow, options: SyncOptions): Promise<SyncResult> => {
          if (row.id === fail) throw new Error("boom");
          synced.push(row.id);
          const recorded = options.recordIdle ? options.recordIdle({ labelFound }) : true;
          decisions.push(recorded);
          return { run: run("completed"), recorded };
        },
        now: () => NOW,
        intervalMs: MINUTE,
      },
    };
  }

  it("checks only due connections and keeps idle checks out of the log", async () => {
    const h = harness([conn("a"), conn("b", { lastSyncAt: ago(10_000) }), conn("c", { lastSyncAt: ago(5 * MINUTE) })]);
    const summary = await runScheduledChecks(h.deps, newSchedulerMemory());
    expect(h.synced).toEqual(["a", "c"]);
    expect(h.decisions).toEqual([false, false]);
    expect(summary).toEqual({ checked: 2, recorded: 0, failed: 0 });
  });

  it("logs a missing Gmail label once per connection, not on every check", async () => {
    const memory = newSchedulerMemory();
    const h = harness([conn("a")], false);
    await runScheduledChecks(h.deps, memory);
    await runScheduledChecks(h.deps, memory);
    expect(h.decisions).toEqual([true, false]);
  });

  it("one connection throwing does not stop the others", async () => {
    const h = harness([conn("a"), conn("b")], true, "a");
    const summary = await runScheduledChecks(h.deps, newSchedulerMemory());
    expect(h.synced).toEqual(["b"]);
    expect(summary.failed).toBe(1);
  });
});
