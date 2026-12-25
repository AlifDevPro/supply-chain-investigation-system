import type { SqlClient, SqlRow } from "@/lib/db/sql";
import type { ErrorClass } from "@/lib/domain/events";
import type { ConnectableProviderId, ZohoRegion } from "@/lib/integrations/providers/registry";
import type {
  ConnectionRepository,
  ConnectionRow,
  ConnectionSettings,
  ConnectionStatus,
  CredentialSource,
  SyncUpdate,
  TokenUpdate,
} from "./connection-types";
import { mapErrors } from "./postgres-governance";

const iso = (value: unknown): string => (value instanceof Date ? value : new Date(String(value))).toISOString();
const isoOrNull = (value: unknown): string | null => (value == null ? null : iso(value));

const COLUMNS = `tenant_id, id, provider, account_label, status, to_jsonb(scopes) as scopes_json, region, settings,
  credential_source, token_ciphertext, key_version, token_expires_at, sync_cursor, last_sync_at, last_error_class, created_by,
  created_at, updated_at, revoked_at`;

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === "string") return JSON.parse(raw) as T;
  return raw as T;
}

function rowToConnection(row: SqlRow): ConnectionRow {
  return {
    tenantId: String(row.tenant_id),
    id: String(row.id),
    provider: String(row.provider) as ConnectableProviderId,
    accountLabel: String(row.account_label),
    status: String(row.status) as ConnectionStatus,
    scopes: parseJson<string[]>(row.scopes_json, []),
    region: row.region == null ? null : (String(row.region) as ZohoRegion),
    settings: parseJson<ConnectionSettings>(row.settings, {}),
    credentialSource: row.credential_source === "organization" ? "organization" : "platform",
    tokenCiphertext: row.token_ciphertext == null ? null : String(row.token_ciphertext),
    keyVersion: Number(row.key_version),
    tokenExpiresAt: isoOrNull(row.token_expires_at),
    syncCursor: row.sync_cursor == null ? null : String(row.sync_cursor),
    lastSyncAt: isoOrNull(row.last_sync_at),
    lastErrorClass: row.last_error_class == null ? null : (String(row.last_error_class) as ErrorClass),
    createdBy: String(row.created_by),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    revokedAt: isoOrNull(row.revoked_at),
  };
}

export class PostgresConnectionRepository implements ConnectionRepository {
  constructor(private readonly client: SqlClient) {}

  async insert(row: ConnectionRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into integration_connections (
             tenant_id, id, provider, account_label, status, scopes, region, settings, token_ciphertext, key_version,
             token_expires_at, sync_cursor, last_sync_at, last_error_class, created_by, created_at, updated_at, revoked_at,
             credential_source
           ) values (
             $1, $2, $3, $4, $5, array(select jsonb_array_elements_text($6::text::jsonb)), $7, $8::text::jsonb, $9, $10,
             $11, $12, $13, $14, $15, $16, $17, $18, $19
           )`,
          [
            row.tenantId, row.id, row.provider, row.accountLabel, row.status, JSON.stringify(row.scopes), row.region,
            JSON.stringify(row.settings), row.tokenCiphertext, row.keyVersion, row.tokenExpiresAt, row.syncCursor,
            row.lastSyncAt, row.lastErrorClass, row.createdBy, row.createdAt, row.updatedAt, row.revokedAt,
            row.credentialSource,
          ],
        ),
      "integration_connections",
    );
  }

  async get(tenantId: string, id: string): Promise<ConnectionRow | null> {
    const rows = await this.client.query(`select ${COLUMNS} from integration_connections where tenant_id = $1 and id = $2`, [tenantId, id]);
    return rows[0] ? rowToConnection(rows[0]) : null;
  }

  async list(tenantId: string, options: { limit: number }): Promise<ConnectionRow[]> {
    const limit = Math.max(1, Math.min(options.limit, 100));
    const rows = await this.client.query(
      `select ${COLUMNS} from integration_connections where tenant_id = $1 order by created_at desc, id desc limit $2`,
      [tenantId, limit],
    );
    return rows.map(rowToConnection);
  }

  async findActiveByAccount(tenantId: string, provider: ConnectableProviderId, accountLabel: string): Promise<ConnectionRow | null> {
    const rows = await this.client.query(
      `select ${COLUMNS} from integration_connections
        where tenant_id = $1 and provider = $2 and account_label = $3 and status <> 'revoked'`,
      [tenantId, provider, accountLabel],
    );
    return rows[0] ? rowToConnection(rows[0]) : null;
  }

  async updateTokens(tenantId: string, id: string, update: TokenUpdate): Promise<boolean> {
    const rows = await this.client.query(
      `update integration_connections
          set token_ciphertext = $3, key_version = $4, token_expires_at = $5, status = 'active',
              last_error_class = null, updated_at = $6, credential_source = coalesce($7, credential_source)
        where tenant_id = $1 and id = $2 and status <> 'revoked'
        returning id`,
      [tenantId, id, update.tokenCiphertext, update.keyVersion, update.tokenExpiresAt, update.at, update.credentialSource ?? null],
    );
    return rows.length > 0;
  }

  async recordSync(tenantId: string, id: string, update: SyncUpdate): Promise<boolean> {
    const keepCursor = update.syncCursor === undefined;
    const rows = await this.client.query(
      `update integration_connections
          set status = $3, sync_cursor = case when $4 then sync_cursor else $5 end,
              last_sync_at = $6, last_error_class = $7, updated_at = $6
        where tenant_id = $1 and id = $2 and status <> 'revoked'
        returning id`,
      [tenantId, id, update.status, keepCursor, keepCursor ? null : update.syncCursor, update.lastSyncAt, update.lastErrorClass],
    );
    return rows.length > 0;
  }

  async updateSettings(tenantId: string, id: string, settings: ConnectionSettings, at: string, options: { resetCursor?: boolean } = {}): Promise<boolean> {
    const rows = await this.client.query(
      `update integration_connections
          set settings = $3::text::jsonb, updated_at = $4,
              sync_cursor = case when $5::boolean then null else sync_cursor end
        where tenant_id = $1 and id = $2 and status <> 'revoked' returning id`,
      [tenantId, id, JSON.stringify(settings), at, Boolean(options.resetCursor)],
    );
    return rows.length > 0;
  }

  async revoke(tenantId: string, id: string, at: string): Promise<boolean> {
    const rows = await this.client.query(
      `update integration_connections
          set status = 'revoked', token_ciphertext = null, token_expires_at = null,
              revoked_at = coalesce(revoked_at, $3), updated_at = $3
        where tenant_id = $1 and id = $2
        returning id`,
      [tenantId, id, at],
    );
    return rows.length > 0;
  }

  async listActiveForSync(limit: number): Promise<ConnectionRow[]> {
    const rows = await this.client.query(
      `select ${COLUMNS} from integration_connections where status <> 'revoked'
        order by last_sync_at asc nulls first, id limit $1`,
      [Math.max(1, Math.min(limit, 500))],
    );
    return rows.map(rowToConnection);
  }

  async countUsingSource(tenantId: string, provider: ConnectableProviderId, source: CredentialSource): Promise<number> {
    const rows = await this.client.query(
      `select count(*)::int as n from integration_connections
        where tenant_id = $1 and provider = $2 and credential_source = $3 and status <> 'revoked'`,
      [tenantId, provider, source],
    );
    return Number(rows[0]?.n ?? 0);
  }
}
