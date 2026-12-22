import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { canManageOrganization, ROLES, type Role } from "@/lib/auth/roles";
import type { StoredUser } from "@/lib/store/governance-types";
import type { InvitationRow, Organization, OrganizationRepository } from "@/lib/store/organization-types";
import { UniqueViolationError } from "@/lib/store/types";
import { hashPassword } from "./password";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PENDING_INVITES = 25;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export type MemberAdminCode =
  | "forbidden"
  | "not_found"
  | "last_manager"
  | "self"
  | "limit"
  | "email_taken"
  | "email_mismatch"
  | "invite_invalid"
  | "invite_expired"
  | "invite_used"
  | "invite_revoked";

export class MemberAdminError extends Error {
  constructor(
    readonly code: MemberAdminCode,
    message: string,
  ) {
    super(message);
    this.name = "MemberAdminError";
  }
}

type Actor = { userId: string; tenantId: string; role: Role };

export const inviteRequestSchema = z.object({
  role: z.enum(ROLES),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email or leave it empty.")
    .transform((v) => (v === "" ? null : v)),
});

export const roleChangeSchema = z.object({
  userId: z.string().regex(/^USR-[A-Za-z0-9-]{4,40}$/),
  role: z.enum(ROLES),
});

export function inviteTokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function requireManager(actor: Actor, what: string): void {
  if (!canManageOrganization(actor.role)) throw new MemberAdminError("forbidden", `Only a manager can ${what}.`);
}

export function invitationStatus(row: InvitationRow, now: Date): "pending" | "accepted" | "revoked" | "expired" {
  if (row.acceptedAt) return "accepted";
  if (row.revokedAt) return "revoked";
  if (Date.parse(row.expiresAt) <= now.getTime()) return "expired";
  return "pending";
}

/** Creates a single-use invite link. The tenant and inviter come from the signed-in actor; the token is returned once. */
export async function createInvite(
  orgs: Pick<OrganizationRepository, "createInvitation" | "listInvitations" | "findUserByEmail">,
  actor: Actor,
  request: { role: Role; email: string | null },
  now: Date = new Date(),
): Promise<{ row: InvitationRow; token: string }> {
  requireManager(actor, "invite members");
  if (request.email) {
    const existing = await orgs.findUserByEmail(request.email);
    if (existing && !(existing.tenantId === actor.tenantId && existing.disabledAt)) {
      throw new MemberAdminError(
        "email_taken",
        existing.tenantId === actor.tenantId ? "That person is already a member." : "That email already belongs to another organization.",
      );
    }
  }
  const pending = (await orgs.listInvitations(actor.tenantId)).filter((i) => invitationStatus(i, now) === "pending");
  if (pending.length >= MAX_PENDING_INVITES) throw new MemberAdminError("limit", "Revoke an open invite first.");
  const token = randomBytes(32).toString("base64url");
  const row: InvitationRow = {
    tenantId: actor.tenantId,
    id: `inv-${randomBytes(8).toString("hex")}`,
    role: request.role,
    email: request.email,
    tokenHash: inviteTokenHash(token),
    createdBy: actor.userId,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + INVITE_TTL_MS).toISOString(),
    acceptedAt: null,
    acceptedUserId: null,
    revokedAt: null,
  };
  await orgs.createInvitation(row);
  return { row, token };
}

export async function revokeInvite(
  orgs: Pick<OrganizationRepository, "revokeInvitation">,
  actor: Actor,
  invitationId: string,
  now: Date = new Date(),
): Promise<void> {
  requireManager(actor, "revoke invites");
  if (!(await orgs.revokeInvitation(actor.tenantId, invitationId, now.toISOString()))) {
    throw new MemberAdminError("not_found", "That invite was not found or is no longer open.");
  }
}

async function activeMember(orgs: Pick<OrganizationRepository, "listMembers">, tenantId: string, userId: string): Promise<StoredUser> {
  const member = (await orgs.listMembers(tenantId)).find((m) => m.id === userId && !m.disabledAt);
  if (!member) throw new MemberAdminError("not_found", "That member was not found.");
  return member;
}

export async function changeMemberRole(
  orgs: Pick<OrganizationRepository, "listMembers" | "updateMemberRole">,
  actor: Actor,
  userId: string,
  role: Role,
): Promise<StoredUser> {
  requireManager(actor, "change roles");
  const member = await activeMember(orgs, actor.tenantId, userId);
  if (member.role === role) return member;
  if (!(await orgs.updateMemberRole(actor.tenantId, userId, role))) {
    throw new MemberAdminError("last_manager", "The organization needs at least one manager.");
  }
  return { ...member, role };
}

export async function removeMember(
  orgs: Pick<OrganizationRepository, "listMembers" | "disableMember">,
  actor: Actor,
  userId: string,
  now: Date = new Date(),
): Promise<StoredUser> {
  requireManager(actor, "remove members");
  if (userId === actor.userId) throw new MemberAdminError("self", "You cannot remove yourself.");
  const member = await activeMember(orgs, actor.tenantId, userId);
  if (!(await orgs.disableMember(actor.tenantId, userId, now.toISOString()))) {
    throw new MemberAdminError("last_manager", "The organization needs at least one manager.");
  }
  return member;
}

/** Resolves an invite link to its organization. Every failure is a typed error; nothing about other invites leaks. */
export async function lookupInvite(
  orgs: Pick<OrganizationRepository, "findInvitationByHash" | "getOrganization">,
  token: string,
  now: Date = new Date(),
): Promise<{ invitation: InvitationRow; organization: Organization }> {
  if (!TOKEN_SHAPE.test(token)) throw new MemberAdminError("invite_invalid", "This invite link is not valid.");
  const invitation = await orgs.findInvitationByHash(inviteTokenHash(token));
  if (!invitation) throw new MemberAdminError("invite_invalid", "This invite link is not valid.");
  const status = invitationStatus(invitation, now);
  if (status === "accepted") throw new MemberAdminError("invite_used", "This invite was already used.");
  if (status === "revoked") throw new MemberAdminError("invite_revoked", "This invite was revoked.");
  if (status === "expired") throw new MemberAdminError("invite_expired", "This invite has expired. Ask for a new link.");
  const organization = await orgs.getOrganization(invitation.tenantId);
  if (!organization) throw new MemberAdminError("invite_invalid", "This invite link is not valid.");
  return { invitation, organization };
}

function visible(value: string): string {
  return [...value].filter((ch) => ch >= " " && ch !== "\u007f").join("").trim().slice(0, 80);
}

async function accept(
  orgs: Pick<OrganizationRepository, "findInvitationByHash" | "getOrganization" | "findUserByEmail" | "acceptInvitation">,
  token: string,
  identity: { email: string; displayName: string; passwordHash: string | null; googleSub: string | null; id?: string },
  now: Date,
): Promise<StoredUser> {
  const { invitation } = await lookupInvite(orgs, token, now);
  const email = identity.email.trim().toLowerCase();
  if (invitation.email && invitation.email !== email) {
    throw new MemberAdminError("email_mismatch", "This invite is for a different email address.");
  }
  const existing = await orgs.findUserByEmail(email);
  if (existing && !(existing.tenantId === invitation.tenantId && existing.disabledAt)) {
    throw new MemberAdminError(
      "email_taken",
      existing.tenantId === invitation.tenantId ? "You are already a member. Sign in instead." : "That email already belongs to another organization.",
    );
  }
  const user: StoredUser = {
    tenantId: invitation.tenantId,
    id: identity.id ?? `USR-${randomBytes(8).toString("hex")}`,
    email,
    displayName: visible(identity.displayName) || visible(email.split("@")[0] ?? "") || "Member",
    role: invitation.role,
    passwordHash: identity.passwordHash,
    googleSub: identity.googleSub,
    disabledAt: null,
    createdAt: now.toISOString(),
    dataMode: "live",
  };
  let joined: StoredUser | null;
  try {
    joined = await orgs.acceptInvitation({ tenantId: invitation.tenantId, id: invitation.id }, user, now.toISOString());
  } catch (error) {
    if (error instanceof UniqueViolationError) throw new MemberAdminError("email_taken", "That email already belongs to an account.");
    throw error;
  }
  if (!joined) throw new MemberAdminError("invite_used", "This invite is no longer open.");
  return joined;
}

export async function acceptInviteWithPassword(params: {
  orgs: Pick<OrganizationRepository, "findInvitationByHash" | "getOrganization" | "findUserByEmail" | "acceptInvitation">;
  token: string;
  email: string;
  displayName: string;
  password: string;
  now?: Date;
}): Promise<StoredUser> {
  return accept(
    params.orgs,
    params.token,
    { email: params.email, displayName: params.displayName, passwordHash: await hashPassword(params.password), googleSub: null },
    params.now ?? new Date(),
  );
}

export async function acceptInviteWithGoogle(params: {
  orgs: Pick<OrganizationRepository, "findInvitationByHash" | "getOrganization" | "findUserByEmail" | "acceptInvitation">;
  token: string;
  identity: { sub: string; email: string; emailVerified: boolean; name: string };
  now?: Date;
}): Promise<StoredUser> {
  if (!params.identity.emailVerified) throw new MemberAdminError("email_mismatch", "Google did not confirm this email address.");
  return accept(
    params.orgs,
    params.token,
    {
      email: params.identity.email,
      displayName: params.identity.name,
      passwordHash: null,
      googleSub: params.identity.sub,
      id: `USR-${createHash("sha256").update(params.identity.sub).digest("hex").slice(0, 16)}`,
    },
    params.now ?? new Date(),
  );
}
