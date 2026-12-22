import { describe, expect, it } from "vitest";
import { memoryRuntime } from "@/test/memory-runtime";
import { accountFromGoogle, EmailTakenError, GoogleAccountError, registerOrganization, registerPasswordUser } from "./register";
import { exchangeGoogleCode, oauthOrigin, readOauthTransaction, createOauthTransaction } from "./google-oauth";
import { verifyPassword } from "./password";

describe("registerPasswordUser", () => {
  it("creates a reviewer and rejects a duplicate email", async () => {
    const runtime = await memoryRuntime("tenant-demo");
    const user = await registerPasswordUser({
      tenantId: "tenant-demo",
      email: "New.User@Demo.Local",
      displayName: "New user",
      password: "long-enough-pass",
      governance: runtime.governance,
    });
    expect(user.role).toBe("reviewer");
    expect(user.email).toBe("new.user@demo.local");
    expect(user.googleSub).toBeNull();
    expect(await verifyPassword("long-enough-pass", user.passwordHash!)).toBe(true);
    await expect(
      registerPasswordUser({
        tenantId: "tenant-demo",
        email: "new.user@demo.local",
        displayName: "Again",
        password: "another-password",
        governance: runtime.governance,
      }),
    ).rejects.toBeInstanceOf(EmailTakenError);
  });
});

describe("registerOrganization", () => {
  it("creates a new organization owned by a manager, with a server-generated id", async () => {
    const runtime = await memoryRuntime("tenant-demo");
    const { user, organization } = await registerOrganization({
      organizationName: "Dhaka Knits Ltd",
      email: "Owner@Knits.Example",
      displayName: "Owner",
      password: "long-enough-pass",
      orgs: runtime.organizations,
    });
    expect(organization.id).toMatch(/^org-[a-f0-9]{16}$/);
    expect(organization.slug).toMatch(/^dhaka-knits-ltd-/);
    expect(user).toMatchObject({ tenantId: organization.id, role: "manager", email: "owner@knits.example", dataMode: "live" });
    expect(await runtime.organizations.listMembers(organization.id)).toHaveLength(1);
    await expect(
      registerOrganization({ organizationName: "Again", email: "owner@knits.example", displayName: "X", password: "another-password", orgs: runtime.organizations }),
    ).rejects.toBeInstanceOf(EmailTakenError);
  });
});

describe("accountFromGoogle", () => {
  it("gives a new person their own organization as manager and reuses it on the next sign-in", async () => {
    const runtime = await memoryRuntime("tenant-demo");
    const deps = { orgs: runtime.organizations, governance: runtime.governance };
    const created = await accountFromGoogle({
      ...deps,
      identity: { sub: "sub-1", email: "google.user@knits.example", emailVerified: true, name: "Google User" },
    });
    expect(created.role).toBe("manager");
    expect(created.tenantId).not.toBe("tenant-demo");
    expect(created.passwordHash).toBeNull();
    const again = await accountFromGoogle({
      ...deps,
      identity: { sub: "sub-1", email: "google.user@knits.example", emailVerified: true, name: "Google User" },
    });
    expect(again).toMatchObject({ id: created.id, tenantId: created.tenantId });
  });

  it("links an existing account by email and keeps its organization and role", async () => {
    const runtime = await memoryRuntime("tenant-demo");
    const linked = await accountFromGoogle({
      orgs: runtime.organizations,
      governance: runtime.governance,
      identity: { sub: "sub-manager", email: "manager@demo.local", emailVerified: true, name: "Ignored" },
    });
    expect(linked).toMatchObject({ id: "USR-MANAGER", tenantId: "tenant-demo", role: "manager", googleSub: "sub-manager" });
  });

  it("refuses unverified email and a different Google account for a linked email", async () => {
    const runtime = await memoryRuntime("tenant-demo");
    const deps = { orgs: runtime.organizations, governance: runtime.governance };
    await expect(
      accountFromGoogle({ ...deps, identity: { sub: "sub-x", email: "unverified@demo.local", emailVerified: false, name: "No" } }),
    ).rejects.toBeInstanceOf(GoogleAccountError);
    await accountFromGoogle({ ...deps, identity: { sub: "sub-a", email: "manager@demo.local", emailVerified: true, name: "M" } });
    await expect(
      accountFromGoogle({ ...deps, identity: { sub: "sub-b", email: "manager@demo.local", emailVerified: true, name: "M" } }),
    ).rejects.toMatchObject({ reason: "conflict" });
  });
});

describe("google oauth helpers", () => {
  it("rejects a forged state cookie and a non-local http origin", () => {
    const tx = createOauthTransaction("/review", "x".repeat(32));
    expect(readOauthTransaction(tx.cookie, "x".repeat(32))?.next).toBe("/review");
    expect(readOauthTransaction(`${tx.cookie}tampered`, "x".repeat(32))).toBeNull();
    expect(oauthOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(oauthOrigin("http://evil.example")).toBeNull();
    expect(oauthOrigin("https://app.example")).toBe("https://app.example");
  });

  it("carries an invite token inside the signed state, and only a well-formed one", () => {
    const secret = "x".repeat(32);
    const token = "A".repeat(43);
    expect(readOauthTransaction(createOauthTransaction("/", secret, Date.now(), token).cookie, secret)?.invite).toBe(token);
    expect(readOauthTransaction(createOauthTransaction("/", secret).cookie, secret)?.invite).toBeNull();
    expect(readOauthTransaction(createOauthTransaction("/", secret, Date.now(), "short").cookie, secret)?.invite).toBeNull();
  });

  it("reads a verified email from the userinfo response and drops the access token", async () => {
    const fetchImpl = (async (url: string) => {
      if (String(url).includes("token")) {
        return new Response(JSON.stringify({ access_token: "secret-token" }), { status: 200 });
      }
      return new Response(JSON.stringify({ sub: "abc", email: "a@demo.local", email_verified: true, name: "A" }), { status: 200 });
    }) as typeof fetch;
    const identity = await exchangeGoogleCode({
      code: "code",
      verifier: "verifier",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
      clientId: "client",
      clientSecret: "secret",
      fetchImpl,
    });
    expect(identity).toEqual({ sub: "abc", email: "a@demo.local", emailVerified: true, name: "A" });
  });
});
