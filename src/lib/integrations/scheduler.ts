import type { ConnectionRow } from "@/lib/store/connection-types";
import type { SyncOptions, SyncResult } from "./connections";

/** Connections checked per tick, oldest check first; the rest wait for the next tick. */
export const MAX_CONNECTIONS_PER_TICK = 25;
/** A connection whose last check failed is retried less often, so a broken token does not log on every tick. */
export const ERROR_BACKOFF_MULTIPLIER = 10;
const MIN_ERROR_BACKOFF_MS = 5 * 60_000;
const MAX_ERROR_BACKOFF_MS = 30 * 60_000;
/** Ticks fire slightly early or late; a connection within this margin of its interval counts as due. */
const MAX_DUE_TOLERANCE_MS = 5_000;
/**
 * Shortest gap between checks per provider, whatever the configured interval. Zoho Inventory caps API calls per
 * organization per day (1,000 on the free plan); one check every 90 seconds stays under it (960 a day).
 */
export const PROVIDER_MIN_INTERVAL_MS: Partial<Record<ConnectionRow["provider"], number>> = {
  zoho_inventory: 90_000,
};

export interface ScheduledCheckDeps {
  listConnections(limit: number): Promise<ConnectionRow[]>;
  sync(row: ConnectionRow, options: SyncOptions): Promise<SyncResult>;
  now(): Date;
  intervalMs: number;
  onError?(row: ConnectionRow, error: unknown): void;
}

/** Remembers, per process, which connections already reported a missing Gmail label, so it is logged once. */
export interface SchedulerMemory {
  labelMissing: Set<string>;
}

export function newSchedulerMemory(): SchedulerMemory {
  return { labelMissing: new Set() };
}

export function isDue(row: ConnectionRow, now: Date, intervalMs: number): boolean {
  if (row.status === "revoked") return false;
  if (!row.lastSyncAt) return true;
  const elapsed = now.getTime() - Date.parse(row.lastSyncAt);
  if (!Number.isFinite(elapsed)) return true;
  const interval = Math.max(intervalMs, PROVIDER_MIN_INTERVAL_MS[row.provider] ?? 0);
  const wait =
    row.status === "error"
      ? Math.min(Math.max(interval * ERROR_BACKOFF_MULTIPLIER, MIN_ERROR_BACKOFF_MS), MAX_ERROR_BACKOFF_MS)
      : interval;
  return elapsed >= wait - Math.min(MAX_DUE_TOLERANCE_MS, interval / 4);
}

export interface TickSummary {
  checked: number;
  recorded: number;
  failed: number;
}

/**
 * Checks every due connection once, one at a time. Idle checks (nothing new) are not written to the activity
 * log; a missing Gmail label is written once per process until the label appears.
 */
export async function runScheduledChecks(deps: ScheduledCheckDeps, memory: SchedulerMemory): Promise<TickSummary> {
  const summary: TickSummary = { checked: 0, recorded: 0, failed: 0 };
  const rows = await deps.listConnections(MAX_CONNECTIONS_PER_TICK);
  for (const row of rows) {
    if (!isDue(row, deps.now(), deps.intervalMs)) continue;
    summary.checked += 1;
    try {
      const { run, recorded } = await deps.sync(row, {
        recordIdle: ({ labelFound }) => {
          if (labelFound) {
            memory.labelMissing.delete(row.id);
            return false;
          }
          if (memory.labelMissing.has(row.id)) return false;
          memory.labelMissing.add(row.id);
          return true;
        },
      });
      if (recorded) summary.recorded += 1;
      if (run.status === "failed") summary.failed += 1;
    } catch (error) {
      summary.failed += 1;
      deps.onError?.(row, error);
    }
  }
  return summary;
}
