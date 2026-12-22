import { beforeEach, describe, expect, it } from "vitest";
import type { Runtime } from "@/lib/runtime";
import { makeConnection } from "@/lib/store/connection-contract";
import type { MemoryDb } from "@/lib/store/memory";
import { memoryRuntime } from "@/test/memory-runtime";
import {
  createOAuthClientResolver,
  deleteOrgOAuthClient,
  OAuthAppError,
  oauthClientAad,
  orgOAuthClientSchema,
  saveOrgOAuthClient,
} from "./oauth-clients";

const TENANT = "tenant-a";
const OTHER = "tenant-b";
const MANAGER = { userId: "USR-MANAGER", tenantId: TENANT, role: "manager" as const };
const PLATFORM = {
  gmail: { clientId: "platform-google-id", clientSecret: "platform-google-secret" },
  zoho_inventory: null,
};
const OWN = { provider: "gmail" as const, clientId: "own-google-client.apps", clientSecret: "own-google-secret-value" };

let runtime: Runtime & { db: MemoryDb };

function resolver(vault = runtime.vault) {
  return createOAuthClientResolver({ platform: PLATFORM, orgs: runtime.organizations, vault });
}

beforeEach(async () => {
  runtime = await memoryRuntime(TENANT);
});

describe("OAuth app resolution", () => {
  it("uses the platform app until the organization saves its own, then prefers its own", async () => {
    expect(await resolver().resolve(TENANT, "gmail")).toMatchObject({ clientId: "platform-google-id", source: "platform" });
    expect(await resolver().resolve(TENANT, "zoho_inventory")).toBeNull();
    await saveOrgOAuthClient(runtime.organizations, runtime.vault, MANAGER, OWN);
    expect(await resolver().resolve(TENANT, "gmail")).toEqual({ clientId: OWN.clientId, clientSecret: OWN.clientSecret, source: "organization" });
    // An explicit source returns exactly that app, never the other one.
    expect(await resolver().resolve(TENANT, "gmail", "platform")).toMatchObject({ source: "platform" });
    expect(await resolver().resolve(OTHER, "gmail", "organization")).toBeNull();
  });

  it("stores the secret sealed and bound to the organization and provider", async () => {
    await saveOrgOAuthClient(runtime.organizations, runtime.vault, MANAGER, OWN);
    const row = await runtime.organizations.getOAuthClient(TENANT, "gmail");
    expect(row?.secretCiphertext).not.toContain(OWN.clientSecret);
    expect(runtime.vault!.decrypt(row!.secretCiphertext, oauthClientAad(TENANT, "gmail"))).toBe(OWN.clientSecret);
    expect(() => runtime.vault!.decrypt(row!.secretCiphertext, oauthClientAad(OTHER, "gmail"))).toThrow();
    expect(() => runtime.vault!.decrypt(row!.secretCiphertext, oauthClientAad(TENANT, "zoho_inventory"))).toThrow();
  });

  it("does not fall back to the platform app when the saved app cannot be unsealed", async () => {
    await saveOrgOAuthClient(runtime.organizations, runtime.vault, MANAGER, OWN);
    const row = (await runtime.organizations.getOAuthClient(TENANT, "gmail"))!;
    await runtime.organizations.upsertOAuthClient({ ...row, secretCiphertext: "v1.AAAA.BBBB.CCCC" });
    expect(await resolver().resolve(TENANT, "gmail")).toBeNull();
    expect(await resolver(null).resolve(TENANT, "gmail")).toBeNull();
  });

  it("lets only managers save, and requires the token vault", async () => {
    await expect(saveOrgOAuthClient(runtime.organizations, runtime.vault, { ...MANAGER, role: "procurement" }, OWN)).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(saveOrgOAuthClient(runtime.organizations, null, MANAGER, OWN)).rejects.toMatchObject({ code: "vault_unavailable" });
  });

  it("refuses to delete an app that a live connection still uses", async () => {
    await saveOrgOAuthClient(runtime.organizations, runtime.vault, MANAGER, OWN);
    await runtime.connections.insert(makeConnection(TENANT, "CON-1", { createdBy: "USR-MANAGER", credentialSource: "organization" }));
    await expect(deleteOrgOAuthClient(runtime.organizations, runtime.connections, MANAGER, "gmail")).rejects.toBeInstanceOf(OAuthAppError);
    await runtime.connections.revoke(TENANT, "CON-1", new Date().toISOString());
    await deleteOrgOAuthClient(runtime.organizations, runtime.connections, MANAGER, "gmail");
    expect(await runtime.organizations.getOAuthClient(TENANT, "gmail")).toBeNull();
    await expect(deleteOrgOAuthClient(runtime.organizations, runtime.connections, MANAGER, "gmail")).rejects.toMatchObject({ code: "not_found" });
  });

  it("validates client IDs and secrets", () => {
    expect(orgOAuthClientSchema.safeParse({ ...OWN, clientId: "short" }).success).toBe(false);
    expect(orgOAuthClientSchema.safeParse({ ...OWN, clientId: "has spaces in it" }).success).toBe(false);
    expect(orgOAuthClientSchema.safeParse({ ...OWN, provider: "dropbox" }).success).toBe(false);
    expect(orgOAuthClientSchema.safeParse(OWN).success).toBe(true);
  });
});
