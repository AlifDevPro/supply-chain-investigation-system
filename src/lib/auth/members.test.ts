import { describe, expect, it } from "vitest";
import { MemoryDb } from "@/lib/store/memory";
import { InMemoryOrganizationRepository } from "@/lib/store/memory-organizations";
import {
  acceptInviteWithGoogle,
  acceptInviteWithPassword,
  changeMemberRole,
  createInvite,
  INVITE_TTL_MS,
  inviteRequestSchema,
  inviteTokenHash,
  lookupInvite,
  MemberAdminError,
  removeMember,
  revokeInvite,
} from "./members";
import { verifyPassword } from "./password";
import { registerOrganization } from "./register";

async function setup() {
  const db = new MemoryDb();
  const orgs = new InMemoryOrganizationRepository(db);
  const { user: owner, organization } = await registerOrganization({
    organizationName: "Knit Co",
    email: "owner@knit.example",
    displayName: "Owner",
    password: "long-enough-pass",
    orgs,
  });
  const manager = { userId: owner.id, tenantId: organization.id, role: owner.role };
  return { db, orgs, owner, organization, manager };
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof MemberAdminError) return error.code;
    throw error;
  }
  return "ok";
}

describe("invites", () => {
  it("stores only the token digest and resolves the link to its organization", async () => {
    const { db, orgs, manager, organization } = await setup();
    const { row, token } = await createInvite(orgs, manager, { role: "procurement", email: null });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(row.tokenHash).toBe(inviteTokenHash(token));
    expect(JSON.stringify(db.invitations)).not.toContain(token);
    const found = await lookupInvite(orgs, token);
    expect(found.organization.id).toBe(organization.id);
    expect(found.invitation.role).toBe("procurement");
  });

  it("accepts with a password, joins the inviting organization with the invited role, and is single use", async () => {
    const { orgs, manager, organization } = await setup();
    const { token } = await createInvite(orgs, manager, { role: "reviewer", email: null });
    const user = await acceptInviteWithPassword({ orgs, token, email: "New@Knit.Example", displayName: "New", password: "another-long-pass" });
    expect(user).toMatchObject({ tenantId: organization.id, role: "reviewer", email: "new@knit.example", disabledAt: null });
    expect(await verifyPassword("another-long-pass", user.passwordHash!)).toBe(true);
    expect(await code(acceptInviteWithPassword({ orgs, token, email: "other@knit.example", displayName: "X", password: "another-long-pass" }))).toBe(
      "invite_used",
    );
  });

  it("rejects expired, revoked, malformed and unknown links", async () => {
    const { orgs, manager } = await setup();
    const past = new Date(Date.now() - INVITE_TTL_MS - 1000);
    const expired = await createInvite(orgs, manager, { role: "reviewer", email: null }, past);
    expect(await code(lookupInvite(orgs, expired.token))).toBe("invite_expired");

    const revoked = await createInvite(orgs, manager, { role: "reviewer", email: null });
    await revokeInvite(orgs, manager, revoked.row.id);
    expect(await code(lookupInvite(orgs, revoked.token))).toBe("invite_revoked");

    expect(await code(lookupInvite(orgs, "short"))).toBe("invite_invalid");
    expect(await code(lookupInvite(orgs, "A".repeat(43)))).toBe("invite_invalid");
  });

  it("enforces the invited email", async () => {
    const { orgs, manager } = await setup();
    const { token } = await createInvite(orgs, manager, { role: "reviewer", email: "named@knit.example" });
    expect(await code(acceptInviteWithPassword({ orgs, token, email: "someone@knit.example", displayName: "S", password: "long-enough-pass" }))).toBe(
      "email_mismatch",
    );
    const user = await acceptInviteWithGoogle({
      orgs,
      token,
      identity: { sub: "google-sub-1", email: "named@knit.example", emailVerified: true, name: "Named" },
    });
    expect(user.googleSub).toBe("google-sub-1");
  });

  it("refuses emails that belong to another organization or an active member", async () => {
    const { orgs, manager, owner } = await setup();
    await registerOrganization({ organizationName: "Other", email: "elsewhere@other.example", displayName: "E", password: "long-enough-pass", orgs });
    expect(await code(createInvite(orgs, manager, { role: "reviewer", email: "elsewhere@other.example" }))).toBe("email_taken");
    expect(await code(createInvite(orgs, manager, { role: "reviewer", email: owner.email }))).toBe("email_taken");
    const { token } = await createInvite(orgs, manager, { role: "reviewer", email: null });
    expect(await code(acceptInviteWithPassword({ orgs, token, email: "elsewhere@other.example", displayName: "E", password: "long-enough-pass" }))).toBe(
      "email_taken",
    );
  });

  it("re-enables a removed member of the same organization", async () => {
    const { orgs, manager } = await setup();
    const first = await createInvite(orgs, manager, { role: "reviewer", email: null });
    const member = await acceptInviteWithPassword({ orgs, token: first.token, email: "back@knit.example", displayName: "Back", password: "long-enough-pass" });
    await removeMember(orgs, manager, member.id);
    const again = await createInvite(orgs, manager, { role: "procurement", email: "back@knit.example" });
    const rejoined = await acceptInviteWithPassword({ orgs, token: again.token, email: "back@knit.example", displayName: "Back", password: "long-enough-pass" });
    expect(rejoined).toMatchObject({ id: member.id, role: "procurement", disabledAt: null });
  });

  it("allows only managers", async () => {
    const { orgs, manager } = await setup();
    const { token } = await createInvite(orgs, manager, { role: "reviewer", email: null });
    const reviewer = await acceptInviteWithPassword({ orgs, token, email: "r@knit.example", displayName: "R", password: "long-enough-pass" });
    const actor = { userId: reviewer.id, tenantId: reviewer.tenantId, role: reviewer.role };
    expect(await code(createInvite(orgs, actor, { role: "manager", email: null }))).toBe("forbidden");
    expect(await code(changeMemberRole(orgs, actor, reviewer.id, "manager"))).toBe("forbidden");
    expect(await code(removeMember(orgs, actor, manager.userId))).toBe("forbidden");
  });

  it("validates the invite form", () => {
    expect(inviteRequestSchema.parse({ role: "reviewer", email: "" })).toEqual({ role: "reviewer", email: null });
    expect(inviteRequestSchema.safeParse({ role: "admin", email: "" }).success).toBe(false);
    expect(inviteRequestSchema.safeParse({ role: "reviewer", email: "not-an-email" }).success).toBe(false);
  });
});

describe("members", () => {
  it("never leaves the organization without an active manager", async () => {
    const { orgs, manager } = await setup();
    expect(await code(changeMemberRole(orgs, manager, manager.userId, "reviewer"))).toBe("last_manager");
    expect(await code(removeMember(orgs, manager, manager.userId))).toBe("self");

    const { token } = await createInvite(orgs, manager, { role: "manager", email: null });
    const second = await acceptInviteWithPassword({ orgs, token, email: "m2@knit.example", displayName: "M2", password: "long-enough-pass" });
    await changeMemberRole(orgs, manager, manager.userId, "reviewer");
    const secondActor = { userId: second.id, tenantId: second.tenantId, role: second.role };
    expect(await code(changeMemberRole(orgs, secondActor, second.id, "reviewer"))).toBe("last_manager");
  });

  it("cannot reach members of another organization", async () => {
    const { orgs, manager } = await setup();
    const other = await registerOrganization({ organizationName: "Other", email: "o@other.example", displayName: "O", password: "long-enough-pass", orgs });
    expect(await code(changeMemberRole(orgs, manager, other.user.id, "reviewer"))).toBe("not_found");
    expect(await code(removeMember(orgs, manager, other.user.id))).toBe("not_found");
  });

  it("removes a member by disabling the account", async () => {
    const { orgs, manager } = await setup();
    const { token } = await createInvite(orgs, manager, { role: "reviewer", email: null });
    const member = await acceptInviteWithPassword({ orgs, token, email: "gone@knit.example", displayName: "Gone", password: "long-enough-pass" });
    await removeMember(orgs, manager, member.id);
    const stored = await orgs.findUserByEmail("gone@knit.example");
    expect(stored?.disabledAt).not.toBeNull();
  });
});
