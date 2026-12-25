import "server-only";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/log";
import { connectionSyncDeps, forTenant, getRuntime } from "@/lib/runtime";
import { syncConnection } from "./connections";
import { newSchedulerMemory, runScheduledChecks } from "./scheduler";

interface AutoSyncGlobals {
  __sciAutoSync?: { timer: ReturnType<typeof setTimeout> | null; running: boolean };
}

/** Lets a connected source's first check start soon after boot without racing the server's own startup. */
const FIRST_TICK_DELAY_MS = 10_000;
/** With per-second checks, every-tick logging would flood the server log; only ticks with news are logged. */

/**
 * Starts the in-process scheduler that checks connected sources for new mail and records. One per process
 * (guarded on globalThis so dev reloads do not stack timers); ticks never overlap. Running several server
 * processes means several schedulers: syncs stay safe because ingestion deduplicates by source record id.
 */
export function startConnectorAutoSync(): void {
  const g = globalThis as unknown as AutoSyncGlobals;
  if (g.__sciAutoSync) return;

  let intervalSeconds: number;
  try {
    intervalSeconds = getEnv().CONNECTOR_SYNC_INTERVAL_SECONDS;
  } catch {
    // The app reports the configuration error itself; the scheduler just stays off.
    return;
  }
  if (intervalSeconds === 0) {
    logEvent("info", "connector.auto_sync.disabled", {});
    return;
  }

  const state: NonNullable<AutoSyncGlobals["__sciAutoSync"]> = { timer: null, running: false };
  g.__sciAutoSync = state;
  const intervalMs = intervalSeconds * 1000;
  const memory = newSchedulerMemory();

  const schedule = (delay: number) => {
    state.timer = setTimeout(tick, delay);
    state.timer.unref?.();
  };

  async function tick() {
    if (state.running) return;
    state.running = true;
    try {
      const base = await getRuntime();
      if (base?.vault) {
        const summary = await runScheduledChecks(
          {
            listConnections: (limit) => base.connections.listActiveForSync(limit),
            sync: (row, options) => {
              const deps = connectionSyncDeps(forTenant(base, row.tenantId));
              if (!deps) throw new Error("Connected sources are not configured.");
              return syncConnection(deps, row, null, options);
            },
            now: () => new Date(),
            intervalMs,
            onError: (row, error) =>
              logEvent("warn", "connector.auto_sync.error", {
                provider: row.provider,
                connectionId: row.id,
                error: error instanceof Error ? error.name : "unknown",
              }),
          },
          memory,
        );
        if (summary.recorded > 0 || summary.failed > 0) logEvent("info", "connector.auto_sync.tick", { ...summary });
      }
    } catch (error) {
      logEvent("warn", "connector.auto_sync.unavailable", { error: error instanceof Error ? error.name : "unknown" });
    } finally {
      state.running = false;
      schedule(intervalMs);
    }
  }

  logEvent("info", "connector.auto_sync.started", { intervalSeconds });
  schedule(FIRST_TICK_DELAY_MS);
}
