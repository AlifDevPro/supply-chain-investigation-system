import type { Role } from "@/lib/auth/roles";
import type { SqlClient, SqlRow } from "@/lib/db/sql";
import type { ConnectableProviderId } from "@/lib/integrations/providers/registry";
import type { StoredUser } from "./governance-types";
import type {
  ApiKeyKind,
  ApiKeyRow,
  InvitationRow,
  Organization,
  OrganizationRepository,
  OrgOAuthClientRow,
} from "./organization-types";
import { mapErrors, rowToUser } from "./postgres-governance";
import { UniqueViolationError } from "./types";

const iso = (value: unknown): string => (value instanceof Date ? value : new Date(String(value))).toISOString();
const USER_COLUMNS = "tenant_id, id, email, display_name, role, password_hash, google_sub, disabled_at, created_at, data_mode";

function rowToOrg(row: SqlRow): Organization {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: row.slug == null ? null : String(row.slug),
    createdByEmail: row.created_by_email == null ? null : String(row.created_by_email),
    createdAt: iso(row.created_at),
  };
}

function rowToKey(row: SqlRow): ApiKeyRow {
  return {
    tenantId: String(row.tenant_id),
    id: String(row.id),
    kind: String(row.kind) as ApiKeyKind,
    label: String(row.label),
    keyDigest: String(row.key_digest),
    createdBy: String(row.created_by),
    createdAt: iso(row.created_at),
    revokedAt: row.revoked_at ? iso(row.revoked_at) : null,
  };
}

export class PostgresOrganizationRepository implements OrganizationRepository {
  constructor(private readonly client: SqlClient) {}

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const rows = await this.client.query(`select ${USER_COLUMNS} from users where email = $1`, [email]);
    return rows[0] ? rowToUser(rows[0]) : null;
  }

  async findUserByGoogleSub(googleSub: string): Promise<StoredUser | null> {
    const rows = await this.client.query(`select ${USER_COLUMNS} from users where google_sub = $1`, [googleSub]);
    return rows[0] ? rowToUser(rows[0]) : null;
  }

  async createOrganizationWithOwner(org: Organization, owner: StoredUser): Promise<void> {
    if (owner.tenantId !== org.id) throw new Error("The owner must belong to the new organization.");
    await mapErrors(
      () =>
        this.client.transaction(async (tx) => {
          await tx.query(
            "insert into tenants (id, name, slug, created_by_email, created_at) values ($1, $2, $3, $4, $5)",
            [org.id, org.name, org.slug, org.createdByEmail, org.createdAt],
          );
          await tx.query(
            `insert into users (tenant_id, id, email, display_name, role, password_hash, google_sub, disabled_at, created_at, data_mode)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'live')`,
            [owner.tenantId, owner.id, owner.email, owner.displayName, owner.role, owner.passwordHash, owner.googleSub, owner.disabledAt, owner.createdAt],
          );
        }),
      "organization",
    );
  }

  async getOrganization(tenantId: string): Promise<Organization | null> {
    const rows = await this.client.query("select id, name, slug, created_by_email, created_at from tenants where id = $1", [tenantId]);
    return rows[0] ? rowToOrg(rows[0]) : null;
  }

  async listMembers(tenantId: string): Promise<StoredUser[]> {
    const rows = await this.client.query(`select ${USER_COLUMNS} from users where tenant_id = $1 order by created_at limit 200`, [tenantId]);
    return rows.map(rowToUser);
  }

  async createApiKey(row: ApiKeyRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into api_keys (tenant_id, id, kind, label, key_digest, created_by, created_at)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [row.tenantId, row.id, row.kind, row.label, row.keyDigest, row.createdBy, row.createdAt],
        ),
      "api_keys",
    );
  }

  async findActiveApiKey(keyDigest: string, kind: ApiKeyKind): Promise<ApiKeyRow | null> {
    const rows = await this.client.query(
      "select * from api_keys where key_digest = $1 and kind = $2 and revoked_at is null",
      [keyDigest, kind],
    );
    return rows[0] ? rowToKey(rows[0]) : null;
  }

  async listApiKeys(tenantId: string): Promise<ApiKeyRow[]> {
    const rows = await this.client.query("select * from api_keys where tenant_id = $1 order by created_at desc limit 100", [tenantId]);
    return rows.map(rowToKey);
  }

  async revokeApiKey(tenantId: string, id: string, at: string): Promise<boolean> {
    const rows = await this.client.query(
      "update api_keys set revoked_at = $3 where tenant_id = $1 and id = $2 and revoked_at is null returning id",
      [tenantId, id, at],
    );
    return rows.length > 0;
  }

  async listOrganizationIds(): Promise<string[]> {
    const rows = await this.client.query("select id from tenants order by created_at limit 10000");
    return rows.map((r) => String(r.id));
  }

  async createInvitation(row: InvitationRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into invitations (tenant_id, id, role, email, token_hash, created_by, created_at, expires_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [row.tenantId, row.id, row.role, row.email, row.tokenHash, row.createdBy, row.createdAt, row.expiresAt],
        ),
      "invitations",
    );
  }

  async listInvitations(tenantId: string): Promise<InvitationRow[]> {
    const rows = await this.client.query("select * from invitations where tenant_id = $1 order by created_at desc limit 100", [tenantId]);
    return rows.map(rowToInvitation);
  }

  async findInvitationByHash(tokenHash: string): Promise<InvitationRow | null> {
    const rows = await this.client.query("select * from invitations where token_hash = $1", [tokenHash]);
    return rows[0] ? rowToInvitation(rows[0]) : null;
  }

  async revokeInvitation(tenantId: string, id: string, at: string): Promise<boolean> {
    const rows = await this.client.query(
      `update invitations set revoked_at = $3
        where tenant_id = $1 and id = $2 and accepted_at is null and revoked_at is null returning id`,
      [tenantId, id, at],
    );
    return rows.length > 0;
  }

  async acceptInvitation(invitation: { tenantId: string; id: string }, user: StoredUser, at: string): Promise<StoredUser | null> {
    if (user.tenantId !== invitation.tenantId) return null;
    return mapErrors(
      () =>
        this.client.transaction(async (tx) => {
          const existingRows = await tx.query(`select ${USER_COLUMNS} from users where email = $1 for update`, [user.email]);
          const existing = existingRows[0] ? rowToUser(existingRows[0]) : null;
          if (existing && (existing.tenantId !== invitation.tenantId || !existing.disabledAt)) {
            throw new UniqueViolationError("users_email");
          }
          const memberId = existing?.id ?? user.id;
          const claimed = await tx.query(
            `update invitations set accepted_at = $3, accepted_user_id = $4
              where tenant_id = $1 and id = $2 and accepted_at is null and revoked_at is null and expires_at > $3
              returning id`,
            [invitation.tenantId, invitation.id, at, memberId],
          );
          if (claimed.length === 0) return null;
          if (existing) {
            const rows = await tx.query(
              `update users set disabled_at = null, role = $3, display_name = $4,
                      password_hash = coalesce($5, password_hash), google_sub = coalesce(google_sub, $6)
                where tenant_id = $1 and id = $2 returning ${USER_COLUMNS}`,
              [existing.tenantId, existing.id, user.role, user.displayName, user.passwordHash, user.googleSub],
            );
            return rowToUser(rows[0]!);
          }
          await tx.query(
            `insert into users (tenant_id, id, email, display_name, role, password_hash, google_sub, disabled_at, created_at, data_mode)
             values ($1, $2, $3, $4, $5, $6, $7, null, $8, 'live')`,
            [user.tenantId, user.id, user.email, user.displayName, user.role, user.passwordHash, user.googleSub, user.createdAt],
          );
          return { ...user, disabledAt: null, dataMode: "live" as const };
        }),
      "users",
    );
  }

  async updateMemberRole(tenantId: string, userId: string, role: Role): Promise<boolean> {
    const rows = await this.client.query(
      `update users set role = $3
        where tenant_id = $1 and id = $2 and disabled_at is null
          and ($3 = 'manager' or role <> 'manager' or exists (
            select 1 from users m where m.tenant_id = $1 and m.id <> $2 and m.role = 'manager' and m.disabled_at is null))
        returning id`,
      [tenantId, userId, role],
    );
    return rows.length > 0;
  }

  async disableMember(tenantId: string, userId: string, at: string): Promise<boolean> {
    const rows = await this.client.query(
      `update users set disabled_at = $3
        where tenant_id = $1 and id = $2 and disabled_at is null
          and (role <> 'manager' or exists (
            select 1 from users m where m.tenant_id = $1 and m.id <> $2 and m.role = 'manager' and m.disabled_at is null))
        returning id`,
      [tenantId, userId, at],
    );
    return rows.length > 0;
  }

  async getOAuthClient(tenantId: string, provider: ConnectableProviderId): Promise<OrgOAuthClientRow | null> {
    const rows = await this.client.query("select * from organization_oauth_clients where tenant_id = $1 and provider = $2", [tenantId, provider]);
    return rows[0] ? rowToOAuthClient(rows[0]) : null;
  }

  async listOAuthClients(tenantId: string): Promise<OrgOAuthClientRow[]> {
    const rows = await this.client.query("select * from organization_oauth_clients where tenant_id = $1 order by provider", [tenantId]);
    return rows.map(rowToOAuthClient);
  }

  async upsertOAuthClient(row: OrgOAuthClientRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into organization_oauth_clients (tenant_id, provider, client_id, secret_ciphertext, key_version, updated_by, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (tenant_id, provider) do update
             set client_id = excluded.client_id, secret_ciphertext = excluded.secret_ciphertext,
                 key_version = excluded.key_version, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          [row.tenantId, row.provider, row.clientId, row.secretCiphertext, row.keyVersion, row.updatedBy, row.updatedAt],
        ),
      "organization_oauth_clients",
    );
  }

  async deleteOAuthClient(tenantId: string, provider: ConnectableProviderId): Promise<boolean> {
    const rows = await this.client.query(
      "delete from organization_oauth_clients where tenant_id = $1 and provider = $2 returning provider",
      [tenantId, provider],
    );
    return rows.length > 0;
  }
}

function rowToInvitation(row: SqlRow): InvitationRow {
  return {
    tenantId: String(row.tenant_id),
    id: String(row.id),
    role: String(row.role) as Role,
    email: row.email == null ? null : String(row.email),
    tokenHash: String(row.token_hash),
    createdBy: String(row.created_by),
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
    acceptedAt: row.accepted_at ? iso(row.accepted_at) : null,
    acceptedUserId: row.accepted_user_id == null ? null : String(row.accepted_user_id),
    revokedAt: row.revoked_at ? iso(row.revoked_at) : null,
  };
}

function rowToOAuthClient(row: SqlRow): OrgOAuthClientRow {
  return {
    tenantId: String(row.tenant_id),
    provider: String(row.provider) as ConnectableProviderId,
    clientId: String(row.client_id),
    secretCiphertext: String(row.secret_ciphertext),
    keyVersion: Number(row.key_version),
    updatedBy: String(row.updated_by),
    updatedAt: iso(row.updated_at),
  };
}
