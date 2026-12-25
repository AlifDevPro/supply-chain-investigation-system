import type { ErrorClass } from "@/lib/domain/events";
import type { ConnectableProviderId, ZohoRegion } from "@/lib/integrations/providers/registry";

export type ConnectionStatus = "active" | "error" | "revoked";

/** Which OAuth app issued the connection's tokens: the server's platform app or the organization's own. */
export type CredentialSource = "platform" | "organization";

export type ConnectionSettings = Record<string, string | number | boolean>;

/** One organization's OAuth connection to a provider account. Tokens are ciphertext only. */
export interface ConnectionRow {
  tenantId: string;
  id: string;
  provider: ConnectableProviderId;
  accountLabel: string;
  status: ConnectionStatus;
  scopes: string[];
  region: ZohoRegion | null;
  settings: ConnectionSettings;
  credentialSource: CredentialSource;
  tokenCiphertext: string | null;
  keyVersion: number;
  tokenExpiresAt: string | null;
  syncCursor: string | null;
  lastSyncAt: string | null;
  lastErrorClass: ErrorClass | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface TokenUpdate {
  tokenCiphertext: string;
  keyVersion: number;
  tokenExpiresAt: string | null;
  at: string;
  /** Set on reconnect: refreshes must use the app that issued the new tokens. */
  credentialSource?: CredentialSource;
}

export interface SyncUpdate {
  status: "active" | "error";
  /** Undefined keeps the stored cursor. */
  syncCursor?: string | null;
  lastSyncAt: string;
  lastErrorClass: ErrorClass | null;
}

export interface ConnectionRepository {
  /** Throws UniqueViolationError when the account is already connected in this organization. */
  insert(row: ConnectionRow): Promise<void>;
  get(tenantId: string, id: string): Promise<ConnectionRow | null>;
  /** Newest first, including revoked rows (for history). */
  list(tenantId: string, options: { limit: number }): Promise<ConnectionRow[]>;
  findActiveByAccount(tenantId: string, provider: ConnectableProviderId, accountLabel: string): Promise<ConnectionRow | null>;
  /** Replaces the token of a non-revoked connection and marks it active. Returns false when none matched. */
  updateTokens(tenantId: string, id: string, update: TokenUpdate): Promise<boolean>;
  recordSync(tenantId: string, id: string, update: SyncUpdate): Promise<boolean>;
  /** `resetCursor` clears the sync cursor, so the next sync starts from a bounded initial scan. */
  updateSettings(tenantId: string, id: string, settings: ConnectionSettings, at: string, options?: { resetCursor?: boolean }): Promise<boolean>;
  /** Marks the connection revoked and erases the token ciphertext. Idempotent. */
  revoke(tenantId: string, id: string, at: string): Promise<boolean>;
  /**
   * Connections that are not revoked (active or in error, so a transient failure is retried) across every
   * organization, never synced first, then oldest sync first. For the scheduled poller only.
   */
  listActiveForSync(limit: number): Promise<ConnectionRow[]>;
  /** Connections not yet revoked that use the given OAuth app source. */
  countUsingSource(tenantId: string, provider: ConnectableProviderId, source: CredentialSource): Promise<number>;
}
