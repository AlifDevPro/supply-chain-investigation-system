import type { ConnectionView, ConnectorRunView, IntegrationsViewData, OwnAppView } from "@/components/integrations/types";
import type { ConnectableProviderId } from "@/lib/integrations/providers/registry";
import { getEnv } from "@/lib/env";
import { listToolDefs } from "@/lib/mcp/host";
import type { ConnectionRow } from "@/lib/store/connection-types";
import type { ConnectorRunRow } from "@/lib/store/integration-types";
import type { OrgOAuthClientRow } from "@/lib/store/organization-types";
import type { Freshness } from "./index";
import { openStore, persistedFreshness, readFailed, viewerCanManage } from "./index";

/** Codes the connect and callback routes redirect with. Anything else is ignored rather than echoed. */
export const CONNECT_NOTICE_CODES = [
  "unconfigured",
  "encryption_unconfigured",
  "forbidden",
  "unknown_provider",
  "invalid_region",
  "limited",
  "origin",
  "state",
  "provider_mismatch",
  "denied",
  "missing_code",
  "scope_denied",
  "exchange_failed",
  "identity_failed",
  "no_organization",
] as const;

const RUNS_PER_CONNECTION = 8;

export function parseConnectNotice(search: Record<string, string | string[] | undefined>): IntegrationsViewData["notice"] {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = first(search.error);
  if (error && (CONNECT_NOTICE_CODES as readonly string[]).includes(error)) return { kind: "error", code: error };
  const connected = first(search.connected);
  if (connected && /^CON-[a-f0-9]{16}$/.test(connected)) return { kind: "connected", code: connected };
  return null;
}

function toRunView(r: ConnectorRunRow): ConnectorRunView {
  return {
    id: r.id,
    connectionId: r.connectionId,
    connectorId: r.connectorId,
    status: r.status,
    at: r.at,
    durationMs: r.durationMs,
    signalsIngested: r.signalsIngested,
    errorClass: r.errorClass,
    httpStatusClass: r.httpStatusClass,
    metadata: r.metadata,
  };
}

/** Explicit field mapping: the token ciphertext, key version and sync cursor never reach the browser. */
export function toConnectionView(row: ConnectionRow, members: Map<string, string>, runs: ConnectorRunRow[]): ConnectionView {
  const setting = (key: string) => (typeof row.settings[key] === "string" ? (row.settings[key] as string) : null);
  return {
    id: row.id,
    provider: row.provider,
    accountLabel: row.accountLabel,
    status: row.status,
    scopes: row.scopes,
    region: row.region,
    gmailLabel: row.provider === "gmail" ? setting("label") : null,
    organizationName: row.provider === "zoho_inventory" ? setting("organizationName") : null,
    connectedBy: members.get(row.createdBy) ?? row.createdBy,
    createdAt: row.createdAt,
    lastSyncAt: row.lastSyncAt,
    lastErrorClass: row.lastErrorClass,
    revokedAt: row.revokedAt,
    credentialSource: row.credentialSource,
    runs: runs.filter((r) => r.connectionId === row.id).slice(0, RUNS_PER_CONNECTION).map(toRunView),
  };
}

/** Shows only the last characters of a client ID so a manager can recognise the app. */
function ownAppView(apps: OrgOAuthClientRow[], connections: ConnectionRow[], provider: ConnectableProviderId): OwnAppView | null {
  const app = apps.find((a) => a.provider === provider);
  if (!app) return null;
  return {
    clientIdHint: `…${app.clientId.slice(-6)}`,
    updatedAt: app.updatedAt,
    inUse: connections.filter((c) => c.provider === provider && c.credentialSource === "organization" && c.status !== "revoked").length,
  };
}

export type IntegrationsPageData = IntegrationsViewData & { freshness: Freshness };

export async function getIntegrationsData(search: Record<string, string | string[] | undefined> = {}): Promise<IntegrationsPageData> {
  const rt = await openStore();
  const env = getEnv();
  let connections, runs, members, keys, signals, toolCalls, ownApps;
  try {
    [connections, runs, members, keys, signals, toolCalls, ownApps] = await Promise.all([
      rt.connections.list(rt.tenantId, { limit: 50 }),
      rt.integrations.listConnectorRuns(rt.tenantId, { limit: 200 }),
      rt.organizations.listMembers(rt.tenantId),
      rt.organizations.listApiKeys(rt.tenantId),
      rt.repo.listSignals(rt.tenantId, { limit: 500 }),
      rt.integrations.listToolCalls(rt.tenantId, { limit: 10 }),
      rt.organizations.listOAuthClients(rt.tenantId),
    ]);
  } catch (error) {
    readFailed(error);
  }
  const names = new Map(members.map((m) => [m.id, m.displayName]));
  const bySystem = new Map<string, { count: number; lastReceived: string }>();
  for (const s of signals) {
    const system = s.sourceSystem ?? "unrecorded";
    const prev = bySystem.get(system);
    bySystem.set(system, {
      count: (prev?.count ?? 0) + 1,
      lastReceived: prev && prev.lastReceived > s.receivedAt ? prev.lastReceived : s.receivedAt,
    });
  }
  const activeKeys = (kind: "ingest" | "mcp") => keys.filter((k) => k.kind === kind && !k.revokedAt).length;

  return {
    freshness: persistedFreshness(rt.mode),
    canManage: await viewerCanManage(),
    setup: {
      encryption: rt.vault !== null,
      platform: {
        gmail: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        zoho_inventory: Boolean(env.ZOHO_CLIENT_ID && env.ZOHO_CLIENT_SECRET),
      },
      ownApps: {
        gmail: ownAppView(ownApps, connections, "gmail"),
        zoho_inventory: ownAppView(ownApps, connections, "zoho_inventory"),
      },
    },
    // Disconnected rows stay in the store for history; the page shows current connections only.
    connections: connections.filter((c) => c.status !== "revoked").map((c) => toConnectionView(c, names, runs)),
    autoSyncSeconds: env.CONNECTOR_SYNC_INTERVAL_SECONDS,
    ingest: {
      activeKeys: activeKeys("ingest"),
      bySystem: [...bySystem].map(([system, v]) => ({ system, ...v })).sort((a, b) => b.count - a.count),
    },
    mcp: {
      activeKeys: activeKeys("mcp"),
      tools: listToolDefs(),
      recentCalls: toolCalls.map((c) => ({ id: c.id, toolName: c.toolName, status: c.status, at: c.at, durationMs: c.durationMs, errorClass: c.errorClass })),
    },
    notice: parseConnectNotice(search),
  };
}
