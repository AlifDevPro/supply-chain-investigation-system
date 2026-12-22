import type { Role } from "@/lib/auth/roles";
import type { ConnectableProviderId } from "@/lib/integrations/providers/registry";
import type { StoredUser } from "./governance-types";

/** An organization is a tenant with a display profile. Every self-service sign-up creates one. */
export interface Organization {
  id: string;
  name: string;
  slug: string | null;
  createdByEmail: string | null;
  createdAt: string;
}

export type ApiKeyKind = "ingest" | "mcp";

/** A server-to-server key. Only the SHA-256 digest is stored; the plaintext is shown once at creation. */
export interface ApiKeyRow {
  tenantId: string;
  id: string;
  kind: ApiKeyKind;
  label: string;
  keyDigest: string;
  createdBy: string;
  createdAt: string;
  revokedAt: string | null;
}

/** A single-use invite link. Only the SHA-256 digest of the token is stored. */
export interface InvitationRow {
  tenantId: string;
  id: string;
  role: Role;
  /** When set, only this email may accept. */
  email: string | null;
  tokenHash: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedUserId: string | null;
  revokedAt: string | null;
}

/** An organization's own OAuth app. The secret is ciphertext bound to the organization and provider. */
export interface OrgOAuthClientRow {
  tenantId: string;
  provider: ConnectableProviderId;
  clientId: string;
  secretCiphertext: string;
  keyVersion: number;
  updatedBy: string;
  updatedAt: string;
}

export interface OrganizationRepository {
  /** Email is unique across organizations, so sign-in does not ask which organization to use. */
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserByGoogleSub(googleSub: string): Promise<StoredUser | null>;
  /** Creates the tenant row and its first user atomically. */
  createOrganizationWithOwner(org: Organization, owner: StoredUser): Promise<void>;
  getOrganization(tenantId: string): Promise<Organization | null>;
  listMembers(tenantId: string): Promise<StoredUser[]>;
  createApiKey(row: ApiKeyRow): Promise<void>;
  /** Active (not revoked) key with this digest, from any organization. */
  findActiveApiKey(keyDigest: string, kind: ApiKeyKind): Promise<ApiKeyRow | null>;
  listApiKeys(tenantId: string): Promise<ApiKeyRow[]>;
  revokeApiKey(tenantId: string, id: string, at: string): Promise<boolean>;
  /** Organizations with at least one active connection or key, for background jobs. */
  listOrganizationIds(): Promise<string[]>;

  createInvitation(row: InvitationRow): Promise<void>;
  /** Newest first, including accepted and revoked rows. */
  listInvitations(tenantId: string): Promise<InvitationRow[]>;
  /** Looks up a token digest in any organization (the link decides the organization). */
  findInvitationByHash(tokenHash: string): Promise<InvitationRow | null>;
  revokeInvitation(tenantId: string, id: string, at: string): Promise<boolean>;
  /**
   * Atomically marks a pending, unexpired invitation accepted and adds `user` to its organization. When the email
   * belongs to a removed member of the same organization, that account is re-enabled with the invited role instead.
   * Returns null when the invitation is no longer pending.
   */
  acceptInvitation(invitation: { tenantId: string; id: string }, user: StoredUser, at: string): Promise<StoredUser | null>;
  /** Refuses (returns false) when the change would leave the organization without an active manager. */
  updateMemberRole(tenantId: string, userId: string, role: Role): Promise<boolean>;
  /** Sets disabled_at. Refuses when it would remove the last active manager. */
  disableMember(tenantId: string, userId: string, at: string): Promise<boolean>;

  getOAuthClient(tenantId: string, provider: ConnectableProviderId): Promise<OrgOAuthClientRow | null>;
  listOAuthClients(tenantId: string): Promise<OrgOAuthClientRow[]>;
  upsertOAuthClient(row: OrgOAuthClientRow): Promise<void>;
  deleteOAuthClient(tenantId: string, provider: ConnectableProviderId): Promise<boolean>;
}
