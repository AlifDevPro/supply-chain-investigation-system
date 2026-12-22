import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/session";

const state: { session: SessionUser | null } = { session: null };

vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  readSession: async () => state.session,
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, getEnv: () => actual.parseEnv({ DATA_SOURCE: "memory" }) };
});

import { createInvite, acceptInviteWithPassword, changeMemberRole, removeMember } from "@/lib/auth/members";
import { registerOrganization } from "@/lib/auth/register";
import { currentMember, getRuntime, getSessionRuntime, NoSessionError, requireMember } from "./runtime";

describe("membership is re-checked against the store", () => {
  beforeEach(() => {
    state.session = null;
  });

  it("uses the stored role, and rejects removed members even with a valid cookie", async () => {
    const orgs = (await getRuntime()).organizations;
    const { user: owner, organization } = await registerOrganization({
      organizationName: "Cookie Co",
      email: `owner-${Date.now()}@cookie.example`,
      displayName: "Owner",
      password: "long-enough-pass",
      orgs,
    });
    const manager = { userId: owner.id, tenantId: organization.id, role: owner.role };
    const { token } = await createInvite(orgs, manager, { role: "manager", email: null });
    const member = await acceptInviteWithPassword({ orgs, token, email: `m-${Date.now()}@cookie.example`, displayName: "M", password: "long-enough-pass" });

    // The cookie still says manager after a demotion.
    state.session = { userId: member.id, tenantId: member.tenantId, role: "manager", displayName: "M", email: member.email };
    await changeMemberRole(orgs, manager, member.id, "reviewer");
    expect((await currentMember())?.role).toBe("reviewer");

    await removeMember(orgs, manager, member.id);
    expect(await currentMember()).toBeNull();
    await expect(requireMember()).rejects.toThrow("Sign in required.");
    await expect(getSessionRuntime()).rejects.toBeInstanceOf(NoSessionError);
  });

  it("rejects a cookie for an account that does not exist", async () => {
    state.session = { userId: "USR-GHOST", tenantId: "org-ghost", role: "manager", displayName: "G", email: "g@ghost.example" };
    expect(await currentMember()).toBeNull();
  });
});
