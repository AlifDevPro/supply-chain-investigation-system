import { describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/auth/session-crypto";
import { checkCallback, checkConnectStart } from "./connect-flow";
import { connectionAad, createTokenVault, TokenVaultError } from "./crypto";
import { createConnectTransaction, readConnectTransaction, zohoApiBase } from "./oauth";

const KEY = "1a".repeat(32);
const SECRET = "s".repeat(40);

describe("token vault", () => {
  it("round-trips and never stores plaintext", () => {
    const vault = createTokenVault(KEY)!;
    const { ciphertext, keyVersion } = vault.encrypt("ya29.secret-token", connectionAad("t1", "CON-1"));
    expect(keyVersion).toBe(1);
    expect(ciphertext).not.toContain("secret-token");
    expect(vault.decrypt(ciphertext, connectionAad("t1", "CON-1"))).toBe("ya29.secret-token");
  });

  it("refuses a ciphertext copied to another organization or connection", () => {
    const vault = createTokenVault(KEY)!;
    const { ciphertext } = vault.encrypt("token", connectionAad("t1", "CON-1"));
    expect(() => vault.decrypt(ciphertext, connectionAad("t2", "CON-1"))).toThrow(TokenVaultError);
    expect(() => vault.decrypt(ciphertext, connectionAad("t1", "CON-2"))).toThrow(TokenVaultError);
  });

  it("refuses tampered ciphertext and a different key", () => {
    const vault = createTokenVault(KEY)!;
    const { ciphertext } = vault.encrypt("token", "aad");
    const parts = ciphertext.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => vault.decrypt(parts.join("."), "aad")).toThrow(TokenVaultError);
    expect(() => createTokenVault("2b".repeat(32))!.decrypt(ciphertext, "aad")).toThrow(TokenVaultError);
  });

  it("is unavailable without a key and rejects a malformed key", () => {
    expect(createTokenVault(undefined)).toBeNull();
    expect(() => createTokenVault("short")).toThrow(TokenVaultError);
  });
});

describe("connect transaction cookie", () => {
  const input = { provider: "gmail" as const, tenantId: "t1", userId: "U1", region: null, credentialSource: "platform" as const };

  it("round-trips with a PKCE challenge derived from the verifier", () => {
    const { cookie, transaction, challenge } = createConnectTransaction(input, SECRET, 1_000_000);
    expect(challenge).not.toBe(transaction.verifier);
    expect(readConnectTransaction(cookie, SECRET, 1_000_000 + 1000)).toEqual(transaction);
  });

  it("rejects a tampered, re-signed with another secret, or expired cookie", () => {
    const { cookie } = createConnectTransaction(input, SECRET, 1_000_000);
    const [payload, sig] = cookie.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload!, "base64url").toString()), tenantId: "t2" })).toString("base64url");
    expect(readConnectTransaction(`${forged}.${sig}`, SECRET, 1_000_000)).toBeNull();
    expect(readConnectTransaction(cookie, "x".repeat(40), 1_000_000)).toBeNull();
    expect(readConnectTransaction(cookie, SECRET, 1_000_000 + 11 * 60 * 1000)).toBeNull();
    expect(readConnectTransaction("garbage", SECRET)).toBeNull();
  });
});

describe("zoho api domain", () => {
  it("accepts only the selected region's API host over https", () => {
    expect(zohoApiBase("eu", "https://www.zohoapis.eu")).toBe("https://www.zohoapis.eu");
    expect(zohoApiBase("com", undefined)).toBe("https://www.zohoapis.com");
    expect(() => zohoApiBase("eu", "https://www.zohoapis.com")).toThrow();
    expect(() => zohoApiBase("com", "https://attacker.example")).toThrow();
    expect(() => zohoApiBase("com", "http://www.zohoapis.com")).toThrow();
  });
});

const manager: SessionUser = { userId: "U1", tenantId: "t1", role: "manager", displayName: "M", email: "m@example.com" };
const reviewer: SessionUser = { ...manager, role: "reviewer" };

describe("connect start authorization", () => {
  const base = { region: null, providerConfigured: () => true, vaultConfigured: true };

  it("requires a signed-in manager", () => {
    expect(checkConnectStart({ ...base, session: null, provider: "gmail" })).toEqual({ ok: false, reason: "sign_in" });
    expect(checkConnectStart({ ...base, session: reviewer, provider: "gmail" })).toEqual({ ok: false, reason: "forbidden" });
    expect(checkConnectStart({ ...base, session: { ...manager, role: "procurement" }, provider: "gmail" })).toEqual({ ok: false, reason: "forbidden" });
    expect(checkConnectStart({ ...base, session: manager, provider: "gmail" })).toEqual({ ok: true, provider: "gmail", region: null });
  });

  it("allows only available providers, configured clients, an encryption key and known regions", () => {
    expect(checkConnectStart({ ...base, session: manager, provider: "sap" })).toEqual({ ok: false, reason: "unknown_provider" });
    expect(checkConnectStart({ ...base, session: manager, provider: "../../evil" })).toEqual({ ok: false, reason: "unknown_provider" });
    expect(checkConnectStart({ ...base, session: manager, provider: "gmail", providerConfigured: () => false })).toEqual({ ok: false, reason: "unconfigured" });
    expect(checkConnectStart({ ...base, session: manager, provider: "gmail", vaultConfigured: false })).toEqual({ ok: false, reason: "encryption_unconfigured" });
    expect(checkConnectStart({ ...base, session: manager, provider: "zoho_inventory", region: "evil.com" })).toEqual({ ok: false, reason: "invalid_region" });
    expect(checkConnectStart({ ...base, session: manager, provider: "zoho_inventory", region: "eu" })).toEqual({ ok: true, provider: "zoho_inventory", region: "eu" });
  });
});

describe("callback validation", () => {
  const { transaction } = createConnectTransaction({ provider: "gmail", tenantId: "t1", userId: "U1", region: null, credentialSource: "platform" }, SECRET);
  const params = (values: Record<string, string>) => new URLSearchParams(values);
  const good = params({ state: transaction.state, code: "auth-code" });

  it("accepts the matching session, provider and state", () => {
    expect(checkCallback({ session: manager, transaction, provider: "gmail", params: good })).toEqual({ ok: true, transaction, code: "auth-code" });
  });

  it("rejects another organization, another user, a demoted user, or a missing transaction", () => {
    expect(checkCallback({ session: { ...manager, tenantId: "t2" }, transaction, provider: "gmail", params: good })).toMatchObject({ reason: "state" });
    expect(checkCallback({ session: { ...manager, userId: "U2" }, transaction, provider: "gmail", params: good })).toMatchObject({ reason: "state" });
    expect(checkCallback({ session: reviewer, transaction, provider: "gmail", params: good })).toMatchObject({ reason: "forbidden" });
    expect(checkCallback({ session: manager, transaction: null, provider: "gmail", params: good })).toMatchObject({ reason: "state" });
  });

  it("rejects a provider mismatch, wrong state, a denied consent and a missing code", () => {
    expect(checkCallback({ session: manager, transaction, provider: "zoho_inventory", params: good })).toMatchObject({ reason: "provider_mismatch" });
    expect(checkCallback({ session: manager, transaction, provider: "gmail", params: params({ state: "x".repeat(32), code: "c" }) })).toMatchObject({ reason: "state" });
    expect(checkCallback({ session: manager, transaction, provider: "gmail", params: params({ state: transaction.state, error: "access_denied" }) })).toMatchObject({ reason: "denied" });
    expect(checkCallback({ session: manager, transaction, provider: "gmail", params: params({ state: transaction.state }) })).toMatchObject({ reason: "missing_code" });
  });
});
