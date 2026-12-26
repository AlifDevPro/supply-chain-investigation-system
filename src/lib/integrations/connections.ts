import { randomUUID } from "node:crypto";
import type { ErrorClass } from "@/lib/domain/events";
import { ingestAndInvestigate } from "@/lib/investigation/ingest";
import type { InvestigationDeps } from "@/lib/investigation/run";
import type { BusinessRecordReader } from "@/lib/investigation/reader";
import type { PipelineDeps } from "@/lib/ingestion/pipeline";
import { logEvent } from "@/lib/log";
import type { BusinessRecordWriter } from "@/lib/store/business-dataset";
import type { ConnectionRepository, ConnectionRow } from "@/lib/store/connection-types";
import type { ConnectorRunRow, IntegrationRepository } from "@/lib/store/integration-types";
import { UniqueViolationError, type EventDraft, type SignalRepository } from "@/lib/store/types";
import { connectionAad, TokenVaultError, type TokenVault } from "./crypto";
import { AdapterFetchError, fetchProviderJson, formBody, type FetchLike } from "./fetch";
import {
  GMAIL_SCOPES,
  revokeUrl,
  storedTokenSchema,
  tokenResponseSchema,
  tokenUrl,
  ZOHO_SCOPES,
  zohoApiBase,
  type ConnectTransaction,
  type StoredToken,
  type TokenResponse,
} from "./oauth";
import type { OAuthClientResolver } from "./oauth-clients";
import { gmailAdapter, sanitizeLabel } from "./providers/gmail";
import type { ConnectableProviderId } from "./providers/registry";
import type { ProviderAdapter } from "./providers/types";
import { zohoInventoryAdapter, ZohoNoOrganizationError } from "./providers/zoho-inventory";

export const ADAPTERS: Record<ConnectableProviderId, ProviderAdapter> = {
  gmail: gmailAdapter,
  zoho_inventory: zohoInventoryAdapter,
};

/** Refresh access tokens this long before they expire. */
const REFRESH_MARGIN_MS = 60_000;

function fetchDetail(error: unknown): string | null {
  if (!(error instanceof AdapterFetchError)) return error instanceof Error ? error.name : null;
  return [error.httpStatus ? `HTTP ${error.httpStatus}` : null, error.providerDetail].filter(Boolean).join(" · ") || null;
}

export class ConnectionError extends Error {
  constructor(
    readonly reason:
      | "unconfigured"
      | "scope_denied"
      | "exchange_failed"
      | "identity_failed"
      | "no_organization"
      | "not_found"
      | "revoked"
      | "token_unavailable",
    message: string,
    readonly errorClass: ErrorClass = "validation_error",
    /** HTTP status and provider error code/message, for server logs only. */
    readonly detail: string | null = null,
  ) {
    super(message);
    this.name = "ConnectionError";
  }
}

export interface ConnectionServiceDeps {
  connections: ConnectionRepository;
  signals: SignalRepository;
  vault: TokenVault;
  clients: OAuthClientResolver;
  fetchImpl?: FetchLike;
  now?: () => Date;
}

export interface SyncDeps extends ConnectionServiceDeps {
  integrations: IntegrationRepository;
  records: BusinessRecordWriter;
  reader: BusinessRecordReader;
  pipeline: PipelineDeps & { investigation: InvestigationDeps };
  /**
   * AI relevance classifier forwarded to the Gmail adapter's inbox filter. When absent the adapter falls
   * back to the static regex check. Bound to the connection tenant at sync time.
   */
  classifier?: (text: string, tenantId: string) => Promise<boolean | null>;
}

const nowOf = (deps: { now?: () => Date }) => (deps.now ? deps.now() : new Date());

function eventDraft(
  type: EventDraft["type"],
  status: EventDraft["status"],
  correlationId: string,
  occurredAt: string,
  durationMs: number | null,
  metadata: Record<string, string | number | boolean>,
  errorClass: ErrorClass | null = null,
): EventDraft {
  return {
    signalId: null,
    caseId: null,
    correlationId,
    type,
    stage: "integration",
    status,
    occurredAt,
    durationMs,
    method: { kind: "system", name: "connector.oauth.v1" },
    retryCount: 0,
    errorClass,
    metadata,
    dataMode: "live",
  };
}

async function emit(deps: { signals: SignalRepository }, tenantId: string, drafts: EventDraft[]): Promise<void> {
  await deps.signals.transaction((tx) => tx.insertEvents(tenantId, drafts));
}

function grantedScopes(provider: ConnectableProviderId, token: TokenResponse): string[] {
  const requested: readonly string[] = provider === "gmail" ? GMAIL_SCOPES : ZOHO_SCOPES;
  if (!token.scope) return [...requested];
  const granted = token.scope.split(/[\s,]+/).filter(Boolean);
  return requested.filter((s) => granted.some((g) => g.toLowerCase() === s.toLowerCase()));
}

async function postToken(provider: ConnectableProviderId, region: ConnectionRow["region"], values: Record<string, string>, fetchImpl?: FetchLike) {
  const { body } = await fetchProviderJson({
    url: tokenUrl(provider, region),
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: formBody(values),
    fetchImpl,
    maxBytes: 64 * 1024,
  });
  // Zoho reports some failures as 200 with an `error` field.
  const error = (body as { error?: unknown } | null)?.error;
  if (typeof error === "string") {
    throw new AdapterFetchError("2xx", error === "invalid_code" || error === "invalid_grant" ? "authorization_denied" : "validation_error", "Token endpoint returned an error.");
  }
  const parsed = tokenResponseSchema.safeParse(body);
  if (!parsed.success) throw new AdapterFetchError("2xx", "validation_error", "Token response failed validation.");
  return parsed.data;
}

function expiresAt(token: TokenResponse, now: Date): string | null {
  return token.expires_in ? new Date(now.getTime() + token.expires_in * 1000).toISOString() : null;
}

/**
 * Completes an OAuth connection after the provider redirects back. The transaction was already verified (cookie
 * signature, expiry, state, and that it belongs to this session's organization and user). Reconnecting an account
 * that is already connected replaces its token instead of creating a duplicate.
 */
export async function completeConnection(
  deps: ConnectionServiceDeps,
  transaction: ConnectTransaction,
  code: string,
  redirectUri: string,
): Promise<ConnectionRow> {
  const provider = transaction.provider;
  const client = await deps.clients.resolve(transaction.tenantId, provider, transaction.credentialSource);
  if (!client) throw new ConnectionError("unconfigured", "This provider is not configured.");
  const now = nowOf(deps);

  let token: TokenResponse;
  try {
    token = await postToken(provider, transaction.region, {
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      ...(provider === "gmail" ? { code_verifier: transaction.verifier } : {}),
    }, deps.fetchImpl);
  } catch (error) {
    throw new ConnectionError("exchange_failed", "The provider did not accept the authorization.", error instanceof AdapterFetchError ? error.errorClass : "internal_error", fetchDetail(error));
  }

  const scopes = grantedScopes(provider, token);
  const required = provider === "gmail" ? GMAIL_SCOPES : ZOHO_SCOPES;
  if (scopes.length < required.length) throw new ConnectionError("scope_denied", "Required read-only access was not granted.", "authorization_denied");

  let apiBase: string | null = null;
  if (provider === "zoho_inventory") {
    try {
      apiBase = zohoApiBase(transaction.region ?? "com", token.api_domain);
    } catch {
      throw new ConnectionError("exchange_failed", "Zoho returned an API domain outside the selected region.", "validation_error");
    }
  }

  let identity;
  try {
    identity = await ADAPTERS[provider].identify({ accessToken: token.access_token, apiBase, fetchImpl: deps.fetchImpl, now });
  } catch (error) {
    if (error instanceof ZohoNoOrganizationError) {
      throw new ConnectionError("no_organization", "The Zoho account has no Inventory organization.", "validation_error", fetchDetail(error));
    }
    throw new ConnectionError("identity_failed", "Could not read the connected account.", error instanceof AdapterFetchError ? error.errorClass : "internal_error", fetchDetail(error));
  }

  const existing = await deps.connections.findActiveByAccount(transaction.tenantId, provider, identity.accountLabel);
  const id = existing?.id ?? `CON-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const stored: StoredToken = {
    accessToken: token.access_token,
    // A reconnect without a new refresh token keeps the previous one.
    refreshToken: token.refresh_token ?? (existing ? readStoredToken(deps.vault, existing).refreshToken : null),
    apiBase,
  };
  const { ciphertext, keyVersion } = deps.vault.encrypt(JSON.stringify(stored), connectionAad(transaction.tenantId, id));
  const at = now.toISOString();

  let row: ConnectionRow;
  if (existing) {
    await deps.connections.updateTokens(transaction.tenantId, id, {
      tokenCiphertext: ciphertext,
      keyVersion,
      tokenExpiresAt: expiresAt(token, now),
      at,
      credentialSource: client.source,
    });
    row = (await deps.connections.get(transaction.tenantId, id))!;
  } else {
    row = {
      tenantId: transaction.tenantId,
      id,
      provider,
      accountLabel: identity.accountLabel,
      status: "active",
      scopes,
      region: provider === "zoho_inventory" ? transaction.region ?? "com" : null,
      settings: identity.settings,
      credentialSource: client.source,
      tokenCiphertext: ciphertext,
      keyVersion,
      tokenExpiresAt: expiresAt(token, now),
      syncCursor: null,
      lastSyncAt: null,
      lastErrorClass: null,
      createdBy: transaction.userId,
      createdAt: at,
      updatedAt: at,
      revokedAt: null,
    };
    try {
      await deps.connections.insert(row);
    } catch (error) {
      if (error instanceof UniqueViolationError) throw new ConnectionError("exchange_failed", "This account was connected at the same time by another request.");
      throw error;
    }
  }

  await emit(deps, transaction.tenantId, [
    eventDraft("connector.connected", "completed", `corr-${id}-${now.getTime()}`, at, null, {
      connector: provider,
      connectionId: id,
      reconnected: Boolean(existing),
      userId: transaction.userId,
    }),
  ]);
  logEvent("info", "connector.connected", { provider, connectionId: id, reconnected: Boolean(existing) });
  return row;
}

function readStoredToken(vault: TokenVault, row: ConnectionRow): StoredToken {
  if (!row.tokenCiphertext) throw new ConnectionError("revoked", "The connection has no stored credentials.", "authorization_denied");
  try {
    const parsed = storedTokenSchema.safeParse(JSON.parse(vault.decrypt(row.tokenCiphertext, connectionAad(row.tenantId, row.id))));
    if (!parsed.success) throw new ConnectionError("token_unavailable", "Stored credentials are malformed.", "internal_error");
    return parsed.data;
  } catch (error) {
    if (error instanceof ConnectionError) throw error;
    if (error instanceof TokenVaultError || error instanceof SyntaxError) {
      throw new ConnectionError("token_unavailable", "Stored credentials could not be decrypted.", "internal_error");
    }
    throw error;
  }
}

/** Returns a usable access token, refreshing (and re-encrypting) it when it is about to expire. */
export async function accessTokenFor(deps: ConnectionServiceDeps, row: ConnectionRow): Promise<{ accessToken: string; apiBase: string | null }> {
  if (row.status === "revoked") throw new ConnectionError("revoked", "The connection was disconnected.", "authorization_denied");
  const stored = readStoredToken(deps.vault, row);
  const now = nowOf(deps);
  const expiry = row.tokenExpiresAt ? Date.parse(row.tokenExpiresAt) : Number.POSITIVE_INFINITY;
  if (expiry - REFRESH_MARGIN_MS > now.getTime()) return { accessToken: stored.accessToken, apiBase: stored.apiBase };

  const client = await deps.clients.resolve(row.tenantId, row.provider, row.credentialSource);
  if (!client) throw new ConnectionError("unconfigured", "The OAuth app that issued this connection is not available.", "validation_error");
  if (!stored.refreshToken) throw new ConnectionError("token_unavailable", "The access token expired and no refresh token is stored.", "authorization_denied");

  const token = await postToken(row.provider, row.region, {
    grant_type: "refresh_token",
    refresh_token: stored.refreshToken,
    client_id: client.clientId,
    client_secret: client.clientSecret,
  }, deps.fetchImpl);
  const apiBase = row.provider === "zoho_inventory" ? zohoApiBase(row.region ?? "com", token.api_domain) : null;
  const next: StoredToken = { accessToken: token.access_token, refreshToken: token.refresh_token ?? stored.refreshToken, apiBase: apiBase ?? stored.apiBase };
  const { ciphertext, keyVersion } = deps.vault.encrypt(JSON.stringify(next), connectionAad(row.tenantId, row.id));
  await deps.connections.updateTokens(row.tenantId, row.id, { tokenCiphertext: ciphertext, keyVersion, tokenExpiresAt: expiresAt(token, now), at: now.toISOString() });
  return { accessToken: next.accessToken, apiBase: next.apiBase };
}

/**
 * Disconnects: asks the provider to revoke the grant (best effort, recorded either way), then erases the stored
 * token. The local revocation happens even when the provider cannot be reached.
 */
export async function disconnectConnection(
  deps: ConnectionServiceDeps,
  tenantId: string,
  connectionId: string,
  userId: string,
): Promise<{ providerRevoked: boolean }> {
  const row = await deps.connections.get(tenantId, connectionId);
  if (!row) throw new ConnectionError("not_found", "Connection not found.", "validation_error");
  if (row.status === "revoked") return { providerRevoked: false };
  let providerRevoked = false;
  try {
    const stored = readStoredToken(deps.vault, row);
    const token = stored.refreshToken ?? stored.accessToken;
    await fetchProviderJson({
      url: `${revokeUrl(row.provider, row.region)}?${new URLSearchParams({ token }).toString()}`,
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      fetchImpl: deps.fetchImpl,
      maxBytes: 16 * 1024,
    });
    providerRevoked = true;
  } catch {
    providerRevoked = false;
  }
  const now = nowOf(deps);
  await deps.connections.revoke(tenantId, connectionId, now.toISOString());
  await emit(deps, tenantId, [
    eventDraft("connector.disconnected", "completed", `corr-${connectionId}-${now.getTime()}`, now.toISOString(), null, {
      connector: row.provider,
      connectionId,
      providerRevoked,
      userId,
    }),
  ]);
  logEvent("info", "connector.disconnected", { provider: row.provider, connectionId, providerRevoked });
  return { providerRevoked };
}

function classify(error: unknown): { errorClass: ErrorClass; httpStatusClass: ConnectorRunRow["httpStatusClass"] } {
  if (error instanceof AdapterFetchError) return { errorClass: error.errorClass, httpStatusClass: error.httpStatusClass };
  if (error instanceof ConnectionError) return { errorClass: error.errorClass, httpStatusClass: null };
  return { errorClass: "internal_error", httpStatusClass: null };
}

export interface SyncResult {
  run: ConnectorRunRow;
  /** False when the run was idle and `recordWhen` asked for it not to be written (automatic checks). */
  recorded: boolean;
}

/** What happened to one message or record a sync read. Shown in the Integrations activity log. */
export type MessageResult =
  | "case_opened"
  | "case_updated"
  | "needs_information"
  | "held_for_review"
  | "not_relevant"
  | "already_received"
  | "rejected"
  | "investigation_failed";

const MESSAGE_STATUS: Record<MessageResult, EventDraft["status"]> = {
  case_opened: "completed",
  case_updated: "completed",
  needs_information: "waiting",
  held_for_review: "waiting",
  not_relevant: "skipped",
  already_received: "skipped",
  rejected: "failed",
  investigation_failed: "failed",
};

export interface SyncOptions {
  /**
   * Decides whether a completed run that read nothing new is written (run row and events). Automatic checks use
   * this to avoid a log line per minute; failures and runs that read messages are always written.
   */
  recordIdle?: (summary: { labelFound: boolean }) => boolean;
}

const subjectOf = (label: string) => (label.length > 100 ? `${label.slice(0, 97)}...` : label);

async function messageResult(deps: SyncDeps, tenantId: string, result: Awaited<ReturnType<typeof ingestAndInvestigate>>): Promise<MessageResult> {
  if (result.outcome.kind === "rejected") return "rejected";
  if (result.outcome.kind === "duplicate") return "already_received";
  const investigation = result.investigation;
  if (!investigation) return "investigation_failed";
  const requests = deps.pipeline.investigation.information?.requests;
  switch (investigation.status) {
    case "created":
    case "updated": {
      const open = requests && investigation.caseId ? await requests.findOpen(tenantId, { caseId: investigation.caseId }) : null;
      if (open) return "needs_information";
      return investigation.status === "created" ? "case_opened" : "case_updated";
    }
    case "held": {
      const open = requests ? await requests.findOpen(tenantId, { signalId: result.outcome.signalId }) : null;
      return open ? "needs_information" : "held_for_review";
    }
    case "skipped":
      return investigation.caseId ? "case_updated" : "not_relevant";
    case "failed":
      return "investigation_failed";
  }
}

/**
 * Runs one bounded sync for a connection: reads new records from the provider, upserts ERP records with
 * provenance, and sends each signal through the same validated ingest pipeline as the ingest API. Failures are
 * recorded on the run and the connection, never reported as success.
 */
export async function syncConnection(
  deps: SyncDeps,
  row: ConnectionRow,
  actorUserId: string | null,
  options: SyncOptions = {},
): Promise<SyncResult> {
  const runId = `RUN-${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const correlationId = `corr-${runId}`;
  const startedAt = nowOf(deps);
  const started = Date.now();
  const startedEvent = eventDraft("connector.poll_started", "completed", correlationId, startedAt.toISOString(), null, {
    connector: row.provider,
    connectionId: row.id,
    runId,
  });

  let run: ConnectorRunRow;
  let idle = false;
  let labelFound = true;
  const messageEvents: EventDraft[] = [];
  try {
    if (row.status === "revoked") throw new ConnectionError("revoked", "The connection was disconnected.", "authorization_denied");
    let syncRow = row;
    const adapter = ADAPTERS[row.provider];
    if (adapter.syncVersion && row.settings.syncVersion !== adapter.syncVersion) {
      const settings = { ...row.settings, syncVersion: adapter.syncVersion };
      const reset = await deps.connections.updateSettings(row.tenantId, row.id, settings, startedAt.toISOString(), { resetCursor: true });
      if (!reset) throw new ConnectionError("not_found", "The connection changed before its source mapping refresh began.");
      syncRow = { ...row, settings, syncCursor: null };
    }
    const token = await accessTokenFor(deps, syncRow);
    const batch = await ADAPTERS[row.provider].fetchBatch({
      ...token,
      fetchImpl: deps.fetchImpl,
      now: startedAt,
      connection: syncRow,
      previousPurchaseOrder: (id) => deps.reader.purchaseOrder(row.tenantId, id),
      classifier: deps.classifier ? (text) => deps.classifier!(text, row.tenantId) : undefined,
      supplierByEmail: deps.reader.supplierByEmail ? (email) => deps.reader.supplierByEmail!(row.tenantId, email) : undefined,
    });

    let upserted = { inserted: 0, updated: 0, unchanged: 0 };
    if (batch.records) upserted = await deps.records.upsertFromSource(row.tenantId, batch.records, row.provider);

    let accepted = 0;
    let duplicates = 0;
    let rejected = 0;
    for (const signal of batch.signals) {
      const result = await ingestAndInvestigate(row.tenantId, JSON.stringify(signal), deps.pipeline);
      if (result.outcome.kind === "accepted") accepted += 1;
      else if (result.outcome.kind === "duplicate") duplicates += 1;
      else rejected += 1;
      const outcome = await messageResult(deps, row.tenantId, result);
      const caseId = result.investigation?.caseId ?? null;
      messageEvents.push({
        ...eventDraft("connector.message_received", MESSAGE_STATUS[outcome], correlationId, nowOf(deps).toISOString(), null, {
          connector: row.provider,
          connectionId: row.id,
          runId,
          subject: subjectOf(signal.label),
          result: outcome,
          ...(caseId ? { caseId } : {}),
        }),
        signalId: result.outcome.signalId,
        caseId,
      });
    }
    labelFound = batch.metadata.labelFound !== false;
    idle = batch.signals.length === 0 && upserted.inserted === 0 && upserted.updated === 0;

    const at = nowOf(deps).toISOString();
    run = {
      tenantId: row.tenantId,
      id: runId,
      connectorId: row.provider,
      connectionId: row.id,
      status: "completed",
      httpStatusClass: "2xx",
      signalsIngested: accepted,
      errorClass: null,
      durationMs: Date.now() - started,
      actorUserId,
      metadata: {
        ...batch.metadata,
        signalsDuplicate: duplicates,
        signalsRejected: rejected,
        recordsInserted: upserted.inserted,
        recordsUpdated: upserted.updated,
      },
      at,
      dataMode: "live",
    };
    await deps.connections.recordSync(row.tenantId, row.id, { status: "active", syncCursor: batch.cursor, lastSyncAt: at, lastErrorClass: null });
  } catch (error) {
    const { errorClass, httpStatusClass } = classify(error);
    const at = nowOf(deps).toISOString();
    run = {
      tenantId: row.tenantId,
      id: runId,
      connectorId: row.provider,
      connectionId: row.id,
      status: "failed",
      httpStatusClass,
      signalsIngested: 0,
      errorClass,
      durationMs: Date.now() - started,
      actorUserId,
      metadata: {},
      at,
      dataMode: "live",
    };
    if (row.status !== "revoked") {
      await deps.connections.recordSync(row.tenantId, row.id, { status: "error", lastSyncAt: at, lastErrorClass: errorClass });
    }
    logEvent("warn", "connector.sync.failed", { provider: row.provider, connectionId: row.id, errorClass });
  }

  if (run.status === "completed" && idle && options.recordIdle && !options.recordIdle({ labelFound })) {
    return { run, recorded: false };
  }

  const summary: Record<string, string | number | boolean> = { connector: row.provider, connectionId: row.id, runId, signalsIngested: run.signalsIngested };
  for (const key of ["messages", "notSupply", "labelFound", "unreadable", "signalsDuplicate", "signalsRejected", "recordsInserted", "recordsUpdated"] as const) {
    const value = run.metadata[key];
    if (typeof value === "number" || typeof value === "boolean") summary[key] = value;
  }
  if (row.provider === "gmail") summary.label = typeof run.metadata.label === "string" ? run.metadata.label : sanitizeLabel(row.settings.label);
  summary.trigger = actorUserId ? "manual" : "automatic";

  await deps.integrations.insertConnectorRun(run);
  await emit(deps, row.tenantId, [
    startedEvent,
    ...messageEvents,
    eventDraft(
      run.status === "completed" ? "connector.poll_completed" : "connector.poll_failed",
      run.status === "completed" ? "completed" : "failed",
      correlationId,
      run.at,
      run.durationMs,
      summary,
      run.errorClass,
    ),
  ]);
  return { run, recorded: true };
}
