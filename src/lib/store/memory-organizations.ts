import type { Role } from "@/lib/auth/roles";
import type { ConnectableProviderId } from "@/lib/integrations/providers/registry";
import type { StoredUser } from "./governance-types";
import type { MemoryDb } from "./memory";
import type {
  ApiKeyKind,
  ApiKeyRow,
  InvitationRow,
  Organization,
  OrganizationRepository,
  OrgOAuthClientRow,
} from "./organization-types";
import { ForeignKeyViolationError, UniqueViolationError } from "./types";

const clone = <T>(v: T): T => structuredClone(v);

export class InMemoryOrganizationRepository implements OrganizationRepository {
  constructor(readonly db: MemoryDb) {}

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    return clone(this.db.users.find((u) => u.email === email) ?? null);
  }

  async findUserByGoogleSub(googleSub: string): Promise<StoredUser | null> {
    return clone(this.db.users.find((u) => u.googleSub === googleSub) ?? null);
  }

  async createOrganizationWithOwner(org: Organization, owner: StoredUser): Promise<void> {
    if (owner.tenantId !== org.id) throw new Error("The owner must belong to the new organization.");
    if (this.db.tenants.has(org.id)) throw new UniqueViolationError("tenants");
    if (org.slug && [...this.db.organizations.values()].some((o) => o.slug === org.slug)) throw new UniqueViolationError("tenants_slug");
    if (this.db.users.some((u) => u.email === owner.email)) throw new UniqueViolationError("users_email");
    if (owner.googleSub && this.db.users.some((u) => u.googleSub === owner.googleSub)) throw new UniqueViolationError("users_google_sub");
    this.db.tenants.add(org.id);
    this.db.organizations.set(org.id, clone(org));
    this.db.users.push(clone(owner));
  }

  async getOrganization(tenantId: string): Promise<Organization | null> {
    const org = this.db.organizations.get(tenantId);
    if (org) return clone(org);
    return this.db.tenants.has(tenantId)
      ? { id: tenantId, name: tenantId, slug: null, createdByEmail: null, createdAt: new Date(0).toISOString() }
      : null;
  }

  async listMembers(tenantId: string): Promise<StoredUser[]> {
    return this.db.users.filter((u) => u.tenantId === tenantId).map(clone);
  }

  async createApiKey(row: ApiKeyRow): Promise<void> {
    if (!this.db.tenants.has(row.tenantId)) throw new ForeignKeyViolationError(row.tenantId);
    if (!this.db.users.some((u) => u.tenantId === row.tenantId && u.id === row.createdBy)) throw new ForeignKeyViolationError("api_keys_creator");
    if (this.db.apiKeys.some((k) => k.keyDigest === row.keyDigest || (k.tenantId === row.tenantId && k.id === row.id))) {
      throw new UniqueViolationError("api_keys");
    }
    this.db.apiKeys.push(clone(row));
  }

  async findActiveApiKey(keyDigest: string, kind: ApiKeyKind): Promise<ApiKeyRow | null> {
    return clone(this.db.apiKeys.find((k) => k.keyDigest === keyDigest && k.kind === kind && !k.revokedAt) ?? null);
  }

  async listApiKeys(tenantId: string): Promise<ApiKeyRow[]> {
    return this.db.apiKeys
      .filter((k) => k.tenantId === tenantId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map(clone);
  }

  async revokeApiKey(tenantId: string, id: string, at: string): Promise<boolean> {
    const key = this.db.apiKeys.find((k) => k.tenantId === tenantId && k.id === id && !k.revokedAt);
    if (!key) return false;
    key.revokedAt = at;
    return true;
  }

  async listOrganizationIds(): Promise<string[]> {
    return [...this.db.tenants];
  }

  async createInvitation(row: InvitationRow): Promise<void> {
    if (!this.db.tenants.has(row.tenantId)) throw new ForeignKeyViolationError(row.tenantId);
    if (!this.db.users.some((u) => u.tenantId === row.tenantId && u.id === row.createdBy)) throw new ForeignKeyViolationError("invitations_creator");
    if (this.db.invitations.some((i) => i.tokenHash === row.tokenHash || (i.tenantId === row.tenantId && i.id === row.id))) {
      throw new UniqueViolationError("invitations");
    }
    this.db.invitations.push(clone(row));
  }

  async listInvitations(tenantId: string): Promise<InvitationRow[]> {
    return this.db.invitations
      .filter((i) => i.tenantId === tenantId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map(clone);
  }

  async findInvitationByHash(tokenHash: string): Promise<InvitationRow | null> {
    return clone(this.db.invitations.find((i) => i.tokenHash === tokenHash) ?? null);
  }

  async revokeInvitation(tenantId: string, id: string, at: string): Promise<boolean> {
    const row = this.db.invitations.find((i) => i.tenantId === tenantId && i.id === id && !i.acceptedAt && !i.revokedAt);
    if (!row) return false;
    row.revokedAt = at;
    return true;
  }

  async acceptInvitation(invitation: { tenantId: string; id: string }, user: StoredUser, at: string): Promise<StoredUser | null> {
    const row = this.db.invitations.find((i) => i.tenantId === invitation.tenantId && i.id === invitation.id);
    if (!row || row.acceptedAt || row.revokedAt || row.expiresAt <= at || user.tenantId !== row.tenantId) return null;
    const existing = this.db.users.find((u) => u.email === user.email);
    let member: StoredUser;
    if (existing) {
      if (existing.tenantId !== row.tenantId || !existing.disabledAt) throw new UniqueViolationError("users_email");
      Object.assign(existing, { disabledAt: null, role: user.role, displayName: user.displayName });
      if (user.passwordHash) existing.passwordHash = user.passwordHash;
      if (user.googleSub && !existing.googleSub) existing.googleSub = user.googleSub;
      member = existing;
    } else {
      if (user.googleSub && this.db.users.some((u) => u.googleSub === user.googleSub)) throw new UniqueViolationError("users_google_sub");
      member = clone(user);
      this.db.users.push(member);
    }
    row.acceptedAt = at;
    row.acceptedUserId = member.id;
    return clone(member);
  }

  private wouldOrphan(tenantId: string, userId: string): boolean {
    const managers = this.db.users.filter((u) => u.tenantId === tenantId && u.role === "manager" && !u.disabledAt);
    return managers.length === 1 && managers[0]!.id === userId;
  }

  async updateMemberRole(tenantId: string, userId: string, role: Role): Promise<boolean> {
    const user = this.db.users.find((u) => u.tenantId === tenantId && u.id === userId && !u.disabledAt);
    if (!user) return false;
    if (role !== "manager" && this.wouldOrphan(tenantId, userId)) return false;
    user.role = role;
    return true;
  }

  async disableMember(tenantId: string, userId: string, at: string): Promise<boolean> {
    const user = this.db.users.find((u) => u.tenantId === tenantId && u.id === userId && !u.disabledAt);
    if (!user || this.wouldOrphan(tenantId, userId)) return false;
    user.disabledAt = at;
    return true;
  }

  async getOAuthClient(tenantId: string, provider: ConnectableProviderId): Promise<OrgOAuthClientRow | null> {
    return clone(this.db.oauthClients.find((c) => c.tenantId === tenantId && c.provider === provider) ?? null);
  }

  async listOAuthClients(tenantId: string): Promise<OrgOAuthClientRow[]> {
    return this.db.oauthClients.filter((c) => c.tenantId === tenantId).map(clone);
  }

  async upsertOAuthClient(row: OrgOAuthClientRow): Promise<void> {
    if (!this.db.users.some((u) => u.tenantId === row.tenantId && u.id === row.updatedBy)) throw new ForeignKeyViolationError("oauth_client_updater");
    const index = this.db.oauthClients.findIndex((c) => c.tenantId === row.tenantId && c.provider === row.provider);
    if (index >= 0) this.db.oauthClients[index] = clone(row);
    else this.db.oauthClients.push(clone(row));
  }

  async deleteOAuthClient(tenantId: string, provider: ConnectableProviderId): Promise<boolean> {
    const before = this.db.oauthClients.length;
    this.db.oauthClients = this.db.oauthClients.filter((c) => !(c.tenantId === tenantId && c.provider === provider));
    return this.db.oauthClients.length < before;
  }
}
