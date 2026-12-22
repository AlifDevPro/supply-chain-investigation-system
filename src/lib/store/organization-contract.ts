import { describe, expect, it } from "vitest";
import type { StoredUser } from "./governance-types";
import type { InvitationRow, OrganizationRepository } from "./organization-types";
import { UniqueViolationError } from "./types";

export interface OrganizationHarness {
  orgs: OrganizationRepository;
  close?: () => Promise<void>;
}

const AT = "2026-10-24T09:00:00.000Z";

function member(tenantId: string, id: string, overrides: Partial<StoredUser> = {}): StoredUser {
  return {
    tenantId,
    id,
    email: `${id.toLowerCase()}@${tenantId}.test`,
    displayName: id,
    role: "manager",
    passwordHash: "scrypt$aaaaaaaaaaaaaaaaaaaaaaaa",
    googleSub: null,
    disabledAt: null,
    createdAt: AT,
    dataMode: "live",
    ...overrides,
  };
}

async function org(orgs: OrganizationRepository, tenantId: string): Promise<StoredUser> {
  const owner = member(tenantId, "USR-OWNER");
  await orgs.createOrganizationWithOwner({ id: tenantId, name: tenantId, slug: null, createdByEmail: owner.email, createdAt: AT }, owner);
  return owner;
}

function invitation(tenantId: string, id: string, overrides: Partial<InvitationRow> = {}): InvitationRow {
  return {
    tenantId,
    id,
    role: "reviewer",
    email: null,
    tokenHash: id.padEnd(64, "0").replace(/[^0-9a-f]/g, "a").slice(0, 64),
    createdBy: "USR-OWNER",
    createdAt: AT,
    expiresAt: "2026-10-31T09:00:00.000Z",
    acceptedAt: null,
    acceptedUserId: null,
    revokedAt: null,
    ...overrides,
  };
}

export function describeOrganizationContract(name: string, factory: () => Promise<OrganizationHarness>) {
  describe(`organization contract (${name})`, () => {
    it("accepts an invitation once and adds the member to the inviting organization", async () => {
      const h = await factory();
      await org(h.orgs, "org-a");
      await h.orgs.createInvitation(invitation("org-a", "inv-1"));
      const joiner = member("org-a", "USR-NEW", { role: "procurement" });
      const later = "2026-10-25T09:00:00.000Z";
      const joined = await h.orgs.acceptInvitation({ tenantId: "org-a", id: "inv-1" }, joiner, later);
      expect(joined).toMatchObject({ id: "USR-NEW", tenantId: "org-a", role: "procurement" });
      expect(await h.orgs.acceptInvitation({ tenantId: "org-a", id: "inv-1" }, member("org-a", "USR-TWO"), later)).toBeNull();
      const [row] = await h.orgs.listInvitations("org-a");
      expect(row).toMatchObject({ acceptedAt: later, acceptedUserId: "USR-NEW" });
      expect((await h.orgs.listMembers("org-a")).map((m) => m.id).sort()).toEqual(["USR-NEW", "USR-OWNER"]);
      await h.close?.();
    });

    it("refuses expired and revoked invitations and keeps them tenant scoped", async () => {
      const h = await factory();
      await org(h.orgs, "org-a");
      await org(h.orgs, "org-b");
      await h.orgs.createInvitation(invitation("org-a", "inv-old", { expiresAt: "2026-10-24T10:00:00.000Z" }));
      expect(await h.orgs.acceptInvitation({ tenantId: "org-a", id: "inv-old" }, member("org-a", "USR-X"), "2026-10-24T11:00:00.000Z")).toBeNull();

      await h.orgs.createInvitation(invitation("org-a", "inv-2"));
      expect(await h.orgs.revokeInvitation("org-b", "inv-2", AT)).toBe(false);
      expect(await h.orgs.revokeInvitation("org-a", "inv-2", AT)).toBe(true);
      expect(await h.orgs.acceptInvitation({ tenantId: "org-a", id: "inv-2" }, member("org-a", "USR-Y"), AT)).toBeNull();
      expect(await h.orgs.listInvitations("org-b")).toEqual([]);
      expect((await h.orgs.findInvitationByHash(invitation("org-a", "inv-2").tokenHash))?.tenantId).toBe("org-a");
      await h.close?.();
    });

    it("rejects an email already used by an active account", async () => {
      const h = await factory();
      const owner = await org(h.orgs, "org-a");
      await h.orgs.createInvitation(invitation("org-a", "inv-3"));
      await expect(
        h.orgs.acceptInvitation({ tenantId: "org-a", id: "inv-3" }, member("org-a", "USR-DUP", { email: owner.email }), AT),
      ).rejects.toBeInstanceOf(UniqueViolationError);
      await h.close?.();
    });

    it("keeps at least one active manager", async () => {
      const h = await factory();
      await org(h.orgs, "org-a");
      expect(await h.orgs.updateMemberRole("org-a", "USR-OWNER", "reviewer")).toBe(false);
      expect(await h.orgs.disableMember("org-a", "USR-OWNER", AT)).toBe(false);

      await h.orgs.createInvitation(invitation("org-a", "inv-4", { role: "manager" }));
      await h.orgs.acceptInvitation({ tenantId: "org-a", id: "inv-4" }, member("org-a", "USR-M2"), AT);
      expect(await h.orgs.updateMemberRole("org-a", "USR-OWNER", "reviewer")).toBe(true);
      expect(await h.orgs.disableMember("org-a", "USR-M2", AT)).toBe(false);
      expect(await h.orgs.updateMemberRole("org-a", "USR-OWNER", "manager")).toBe(true);
      expect(await h.orgs.disableMember("org-a", "USR-M2", AT)).toBe(true);
      const members = await h.orgs.listMembers("org-a");
      expect(members.find((m) => m.id === "USR-M2")?.disabledAt).not.toBeNull();
      await h.close?.();
    });

    it("stores one OAuth app per provider and organization", async () => {
      const h = await factory();
      await org(h.orgs, "org-a");
      await org(h.orgs, "org-b");
      const row = {
        tenantId: "org-a",
        provider: "gmail" as const,
        clientId: "client-id-123.apps.example",
        secretCiphertext: "v1.iv-value.tag-value.body-value",
        keyVersion: 1,
        updatedBy: "USR-OWNER",
        updatedAt: AT,
      };
      await h.orgs.upsertOAuthClient(row);
      await h.orgs.upsertOAuthClient({ ...row, clientId: "client-id-456.apps.example" });
      expect((await h.orgs.getOAuthClient("org-a", "gmail"))?.clientId).toBe("client-id-456.apps.example");
      expect(await h.orgs.getOAuthClient("org-b", "gmail")).toBeNull();
      expect(await h.orgs.listOAuthClients("org-a")).toHaveLength(1);
      expect(await h.orgs.deleteOAuthClient("org-b", "gmail")).toBe(false);
      expect(await h.orgs.deleteOAuthClient("org-a", "gmail")).toBe(true);
      expect(await h.orgs.getOAuthClient("org-a", "gmail")).toBeNull();
      await h.close?.();
    });
  });
}
