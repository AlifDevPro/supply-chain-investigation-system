import { describe, expect, it } from "vitest";
import type { ConnectionRepository, ConnectionRow } from "./connection-types";
import { TENANT_A, TENANT_B } from "./contract";
import { ForeignKeyViolationError, UniqueViolationError } from "./types";

export interface ConnectionHarness {
  connections: ConnectionRepository;
  /** Creates the tenant and a user `USR-OWNER` in it. */
  ensureTenantWithUser: (tenantId: string) => Promise<void>;
  close?: () => Promise<void>;
}

export function makeConnection(tenantId: string, id: string, overrides: Partial<ConnectionRow> = {}): ConnectionRow {
  return {
    tenantId,
    id,
    provider: "gmail",
    accountLabel: "ops@example.com",
    status: "active",
    scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
    region: null,
    settings: { label: "Suppliers" },
    credentialSource: "platform",
    tokenCiphertext: "v1.aaa.bbb.ccc",
    keyVersion: 1,
    tokenExpiresAt: "2026-10-24T10:00:00.000Z",
    syncCursor: null,
    lastSyncAt: null,
    lastErrorClass: null,
    createdBy: "USR-OWNER",
    createdAt: "2026-10-24T09:00:00.000Z",
    updatedAt: "2026-10-24T09:00:00.000Z",
    revokedAt: null,
    ...overrides,
  };
}

export function describeConnectionContract(name: string, factory: () => Promise<ConnectionHarness>) {
  describe(`connection contract (${name})`, () => {
    it("stores, reads and isolates connections by tenant", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.ensureTenantWithUser(TENANT_B);
      await h.connections.insert(makeConnection(TENANT_A, "CONN-A"));
      await h.connections.insert(makeConnection(TENANT_B, "CONN-B", { provider: "zoho_inventory", region: "eu", accountLabel: "Acme Mills" }));
      const a = await h.connections.get(TENANT_A, "CONN-A");
      expect(a).toMatchObject({ provider: "gmail", scopes: ["https://www.googleapis.com/auth/gmail.readonly"], settings: { label: "Suppliers" } });
      expect(await h.connections.get(TENANT_A, "CONN-B")).toBeNull();
      expect((await h.connections.list(TENANT_B, { limit: 10 })).map((c) => c.id)).toEqual(["CONN-B"]);
      expect((await h.connections.get(TENANT_B, "CONN-B"))?.region).toBe("eu");
      expect(await h.connections.updateTokens(TENANT_B, "CONN-A", { tokenCiphertext: "x", keyVersion: 1, tokenExpiresAt: null, at: "2026-10-24T09:10:00.000Z" })).toBe(false);
      await h.close?.();
    });

    it("rejects a second live connection for the same account, and unknown creators", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.connections.insert(makeConnection(TENANT_A, "CONN-1"));
      await expect(h.connections.insert(makeConnection(TENANT_A, "CONN-2"))).rejects.toBeInstanceOf(UniqueViolationError);
      await expect(h.connections.insert(makeConnection(TENANT_A, "CONN-3", { accountLabel: "x@example.com", createdBy: "USR-NOPE" }))).rejects.toBeInstanceOf(
        ForeignKeyViolationError,
      );
      await h.close?.();
    });

    it("updates settings within the tenant and resets the cursor only when asked", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.ensureTenantWithUser(TENANT_B);
      await h.connections.insert(makeConnection(TENANT_A, "CON-S", { syncCursor: "42" }));
      expect(await h.connections.updateSettings(TENANT_B, "CON-S", { label: "x" }, "2026-10-24T09:05:00.000Z")).toBe(false);
      expect(await h.connections.updateSettings(TENANT_A, "CON-S", { label: "Vendors" }, "2026-10-24T09:05:00.000Z")).toBe(true);
      expect(await h.connections.get(TENANT_A, "CON-S")).toMatchObject({ settings: { label: "Vendors" }, syncCursor: "42", lastSyncAt: null });
      await h.connections.updateSettings(TENANT_A, "CON-S", { label: "Mills" }, "2026-10-24T09:06:00.000Z", { resetCursor: true });
      expect(await h.connections.get(TENANT_A, "CON-S")).toMatchObject({ settings: { label: "Mills" }, syncCursor: null, lastSyncAt: null });
      await h.close?.();
    });

    it("revokes by erasing the token, keeps history and allows reconnecting", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.connections.insert(makeConnection(TENANT_A, "CONN-1"));
      expect(await h.connections.revoke(TENANT_A, "CONN-1", "2026-10-24T11:00:00.000Z")).toBe(true);
      const revoked = await h.connections.get(TENANT_A, "CONN-1");
      expect(revoked).toMatchObject({ status: "revoked", tokenCiphertext: null, revokedAt: "2026-10-24T11:00:00.000Z" });
      expect(await h.connections.updateTokens(TENANT_A, "CONN-1", { tokenCiphertext: "v1.x.y.z", keyVersion: 1, tokenExpiresAt: null, at: "2026-10-24T11:01:00.000Z" })).toBe(false);
      expect(await h.connections.findActiveByAccount(TENANT_A, "gmail", "ops@example.com")).toBeNull();
      await h.connections.insert(makeConnection(TENANT_A, "CONN-2", { createdAt: "2026-10-24T12:00:00.000Z" }));
      expect((await h.connections.list(TENANT_A, { limit: 10 })).map((c) => c.id)).toEqual(["CONN-2", "CONN-1"]);
      await h.close?.();
    });

    it("records sync progress, keeps the cursor when not given and lists connections that are not revoked for the poller", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.ensureTenantWithUser(TENANT_B);
      await h.connections.insert(makeConnection(TENANT_A, "CONN-A"));
      await h.connections.insert(makeConnection(TENANT_B, "CONN-B", { status: "error" }));
      await h.connections.recordSync(TENANT_A, "CONN-A", { status: "active", syncCursor: "12345", lastSyncAt: "2026-10-24T09:30:00.000Z", lastErrorClass: null });
      await h.connections.recordSync(TENANT_A, "CONN-A", { status: "error", lastSyncAt: "2026-10-24T09:40:00.000Z", lastErrorClass: "timeout" });
      const row = await h.connections.get(TENANT_A, "CONN-A");
      expect(row).toMatchObject({ syncCursor: "12345", status: "error", lastErrorClass: "timeout" });
      await h.connections.updateTokens(TENANT_A, "CONN-A", { tokenCiphertext: "v1.n.e.w", keyVersion: 1, tokenExpiresAt: null, at: "2026-10-24T09:50:00.000Z" });
      await h.connections.insert(makeConnection(TENANT_B, "CONN-C", { accountLabel: "second@factory.example" }));
      await h.connections.recordSync(TENANT_B, "CONN-C", { status: "active", lastSyncAt: "2026-10-24T09:45:00.000Z", lastErrorClass: null });
      await h.connections.revoke(TENANT_B, "CONN-C", "2026-10-24T09:55:00.000Z");
      expect((await h.connections.listActiveForSync(10)).map((c) => c.id)).toEqual(["CONN-B", "CONN-A"]);
      await h.close?.();
    });

    it("records which OAuth app issued the tokens and counts live connections per app", async () => {
      const h = await factory();
      await h.ensureTenantWithUser(TENANT_A);
      await h.ensureTenantWithUser(TENANT_B);
      await h.connections.insert(makeConnection(TENANT_A, "CONN-O", { credentialSource: "organization" }));
      await h.connections.insert(makeConnection(TENANT_A, "CONN-P", { accountLabel: "b@example.com" }));
      await h.connections.insert(makeConnection(TENANT_B, "CONN-B", { credentialSource: "organization" }));
      expect((await h.connections.get(TENANT_A, "CONN-O"))?.credentialSource).toBe("organization");
      expect(await h.connections.countUsingSource(TENANT_A, "gmail", "organization")).toBe(1);
      await h.connections.updateTokens(TENANT_A, "CONN-P", {
        tokenCiphertext: "v1.n.e.w",
        keyVersion: 1,
        tokenExpiresAt: null,
        at: "2026-10-24T09:50:00.000Z",
        credentialSource: "organization",
      });
      expect(await h.connections.countUsingSource(TENANT_A, "gmail", "organization")).toBe(2);
      await h.connections.revoke(TENANT_A, "CONN-O", "2026-10-24T11:00:00.000Z");
      expect(await h.connections.countUsingSource(TENANT_A, "gmail", "organization")).toBe(1);
      expect(await h.connections.countUsingSource(TENANT_A, "zoho_inventory", "organization")).toBe(0);
      await h.close?.();
    });
  });
}
