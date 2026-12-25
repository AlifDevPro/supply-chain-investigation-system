import type { ConnectableProviderId } from "@/lib/integrations/providers/registry";
import type { ConnectionRepository, ConnectionRow, ConnectionSettings, CredentialSource, SyncUpdate, TokenUpdate } from "./connection-types";
import type { MemoryDb } from "./memory";
import { ForeignKeyViolationError, UniqueViolationError } from "./types";

const clone = <T>(v: T): T => structuredClone(v);
const newestFirst = (a: ConnectionRow, b: ConnectionRow) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);

export class InMemoryConnectionRepository implements ConnectionRepository {
  constructor(readonly db: MemoryDb) {}

  private find(tenantId: string, id: string) {
    return this.db.connections.find((c) => c.tenantId === tenantId && c.id === id) ?? null;
  }

  async insert(row: ConnectionRow): Promise<void> {
    if (!this.db.tenants.has(row.tenantId)) throw new ForeignKeyViolationError("tenant");
    if (!this.db.users.some((u) => u.tenantId === row.tenantId && u.id === row.createdBy)) throw new ForeignKeyViolationError("created_by");
    if (this.find(row.tenantId, row.id)) throw new UniqueViolationError("integration_connections");
    if (row.status !== "revoked" && (await this.findActiveByAccount(row.tenantId, row.provider, row.accountLabel))) {
      throw new UniqueViolationError("integration_connections_account");
    }
    this.db.connections.push(clone(row));
  }

  async get(tenantId: string, id: string): Promise<ConnectionRow | null> {
    const row = this.find(tenantId, id);
    return row ? clone(row) : null;
  }

  async list(tenantId: string, options: { limit: number }): Promise<ConnectionRow[]> {
    return this.db.connections
      .filter((c) => c.tenantId === tenantId)
      .sort(newestFirst)
      .slice(0, Math.max(1, Math.min(options.limit, 100)))
      .map(clone);
  }

  async findActiveByAccount(tenantId: string, provider: ConnectableProviderId, accountLabel: string): Promise<ConnectionRow | null> {
    const row = this.db.connections.find(
      (c) => c.tenantId === tenantId && c.provider === provider && c.accountLabel === accountLabel && c.status !== "revoked",
    );
    return row ? clone(row) : null;
  }

  async updateTokens(tenantId: string, id: string, update: TokenUpdate): Promise<boolean> {
    const row = this.find(tenantId, id);
    if (!row || row.status === "revoked") return false;
    Object.assign(row, {
      tokenCiphertext: update.tokenCiphertext,
      keyVersion: update.keyVersion,
      tokenExpiresAt: update.tokenExpiresAt,
      status: "active",
      lastErrorClass: null,
      updatedAt: update.at,
      ...(update.credentialSource ? { credentialSource: update.credentialSource } : {}),
    });
    return true;
  }

  async recordSync(tenantId: string, id: string, update: SyncUpdate): Promise<boolean> {
    const row = this.find(tenantId, id);
    if (!row || row.status === "revoked") return false;
    row.status = update.status;
    if (update.syncCursor !== undefined) row.syncCursor = update.syncCursor;
    row.lastSyncAt = update.lastSyncAt;
    row.lastErrorClass = update.lastErrorClass;
    row.updatedAt = update.lastSyncAt;
    return true;
  }

  async updateSettings(tenantId: string, id: string, settings: ConnectionSettings, at: string, options: { resetCursor?: boolean } = {}): Promise<boolean> {
    const row = this.find(tenantId, id);
    if (!row || row.status === "revoked") return false;
    row.settings = clone(settings);
    if (options.resetCursor) row.syncCursor = null;
    row.updatedAt = at;
    return true;
  }

  async revoke(tenantId: string, id: string, at: string): Promise<boolean> {
    const row = this.find(tenantId, id);
    if (!row) return false;
    if (row.status !== "revoked") {
      Object.assign(row, { status: "revoked", tokenCiphertext: null, tokenExpiresAt: null, revokedAt: at, updatedAt: at });
    }
    return true;
  }

  async listActiveForSync(limit: number): Promise<ConnectionRow[]> {
    return this.db.connections
      .filter((c) => c.status !== "revoked")
      .sort((a, b) => (a.lastSyncAt ?? "").localeCompare(b.lastSyncAt ?? "") || a.id.localeCompare(b.id))
      .slice(0, Math.max(1, Math.min(limit, 500)))
      .map(clone);
  }

  async countUsingSource(tenantId: string, provider: ConnectableProviderId, source: CredentialSource): Promise<number> {
    return this.db.connections.filter(
      (c) => c.tenantId === tenantId && c.provider === provider && c.credentialSource === source && c.status !== "revoked",
    ).length;
  }
}
