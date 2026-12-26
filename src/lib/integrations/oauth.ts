import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { CredentialSource } from "@/lib/store/connection-types";
import type { ConnectableProviderId, ZohoRegion } from "./providers/registry";

export const CONNECT_COOKIE = "sci_connect";
export const CONNECT_COOKIE_PATH = "/api/integrations";
const TTL_SECONDS = 10 * 60;

export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"] as const;
export const ZOHO_SCOPES = [
  "ZohoInventory.purchaseorders.READ",
  "ZohoInventory.purchasereceives.READ",
  "ZohoInventory.items.READ",
  "ZohoInventory.contacts.READ",
  "ZohoInventory.settings.READ",
] as const;

/** Accounts (OAuth) host and API host per Zoho data center. Token responses must name the matching API host. */
export const ZOHO_HOSTS: Record<ZohoRegion, { accounts: string; api: string }> = {
  com: { accounts: "accounts.zoho.com", api: "www.zohoapis.com" },
  eu: { accounts: "accounts.zoho.eu", api: "www.zohoapis.eu" },
  in: { accounts: "accounts.zoho.in", api: "www.zohoapis.in" },
  "com.au": { accounts: "accounts.zoho.com.au", api: "www.zohoapis.com.au" },
  jp: { accounts: "accounts.zoho.jp", api: "www.zohoapis.jp" },
  ca: { accounts: "accounts.zohocloud.ca", api: "www.zohoapis.ca" },
  sa: { accounts: "accounts.zoho.sa", api: "www.zohoapis.sa" },
  uk: { accounts: "accounts.zoho.uk", api: "www.zohoapis.uk" },
};

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

export interface ConnectTransaction {
  provider: ConnectableProviderId;
  tenantId: string;
  userId: string;
  state: string;
  /** PKCE verifier (Google). Zoho server-based clients use state plus the client secret. */
  verifier: string;
  region: ZohoRegion | null;
  /** The app that started the authorization; the callback must exchange the code with the same one. */
  credentialSource: CredentialSource;
}

const payloadSchema = z.object({
  v: z.literal(1),
  provider: z.enum(["gmail", "zoho_inventory"]),
  tenantId: z.string().min(1).max(80),
  userId: z.string().min(1).max(80),
  state: z.string().min(16).max(128),
  verifier: z.string().min(43).max(128),
  region: z.enum(["com", "eu", "in", "com.au", "jp", "ca", "sa", "uk"]).nullable(),
  credentialSource: z.enum(["platform", "organization"]),
  exp: z.number().int(),
});

function sign(encoded: string, secret: string): string {
  return createHmac("sha256", secret).update(`connect:${encoded}`).digest("base64url");
}

export function createConnectTransaction(
  input: Omit<ConnectTransaction, "state" | "verifier">,
  secret: string,
  now = Date.now(),
): { cookie: string; transaction: ConnectTransaction; challenge: string } {
  const transaction: ConnectTransaction = {
    ...input,
    state: randomBytes(24).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
  };
  const payload = { v: 1 as const, ...transaction, exp: Math.floor(now / 1000) + TTL_SECONDS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const challenge = createHash("sha256").update(transaction.verifier).digest("base64url");
  return { cookie: `${encoded}.${sign(encoded, secret)}`, transaction, challenge };
}

/** Verifies the cookie signature and expiry. Returns null for anything tampered, expired or malformed. */
export function readConnectTransaction(cookie: string, secret: string, now = Date.now()): ConnectTransaction | null {
  const dot = cookie.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = cookie.slice(0, dot);
  const a = Buffer.from(cookie.slice(dot + 1));
  const b = Buffer.from(sign(encoded, secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = payloadSchema.safeParse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
    if (!parsed.success || parsed.data.exp * 1000 <= now) return null;
    const { provider, tenantId, userId, state, verifier, region, credentialSource } = parsed.data;
    return { provider, tenantId, userId, state, verifier, region, credentialSource };
  } catch {
    return null;
  }
}

export function statesMatch(expected: string, received: string | null): boolean {
  if (!received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function redirectUri(origin: string, provider: ConnectableProviderId): string {
  return `${origin}/api/integrations/${provider}/callback`;
}

export function authorizationUrl(params: {
  provider: ConnectableProviderId;
  client: OAuthClient;
  redirectUri: string;
  state: string;
  challenge: string;
  region: ZohoRegion | null;
}): string {
  if (params.provider === "gmail") {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: params.client.clientId,
      redirect_uri: params.redirectUri,
      response_type: "code",
      scope: GMAIL_SCOPES.join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      state: params.state,
      code_challenge: params.challenge,
      code_challenge_method: "S256",
    }).toString();
    return url.toString();
  }
  const hosts = ZOHO_HOSTS[params.region ?? "com"];
  const url = new URL(`https://${hosts.accounts}/oauth/v2/auth`);
  url.search = new URLSearchParams({
    client_id: params.client.clientId,
    redirect_uri: params.redirectUri,
    response_type: "code",
    scope: ZOHO_SCOPES.join(","),
    access_type: "offline",
    prompt: "consent",
    state: params.state,
  }).toString();
  return url.toString();
}

export function tokenUrl(provider: ConnectableProviderId, region: ZohoRegion | null): string {
  if (provider === "gmail") return "https://oauth2.googleapis.com/token";
  return `https://${ZOHO_HOSTS[region ?? "com"].accounts}/oauth/v2/token`;
}

export function revokeUrl(provider: ConnectableProviderId, region: ZohoRegion | null): string {
  if (provider === "gmail") return "https://oauth2.googleapis.com/revoke";
  return `https://${ZOHO_HOSTS[region ?? "com"].accounts}/oauth/v2/token/revoke`;
}

/** The API base a Zoho token may be used against. A token response naming any other host is rejected. */
export function zohoApiBase(region: ZohoRegion, reportedDomain: string | undefined): string {
  const expected = ZOHO_HOSTS[region].api;
  if (reportedDomain !== undefined) {
    let host: string;
    try {
      const url = new URL(reportedDomain);
      if (url.protocol !== "https:") throw new Error("not https");
      host = url.host;
    } catch {
      throw new Error("Zoho returned an invalid API domain.");
    }
    if (host !== expected) throw new Error("Zoho returned an API domain outside the selected region.");
  }
  return `https://${expected}`;
}

/** Token payloads stored (encrypted) per connection. */
export const storedTokenSchema = z.object({
  accessToken: z.string().min(1).max(4096),
  refreshToken: z.string().min(1).max(4096).nullable(),
  apiBase: z.string().url().nullable(),
});
export type StoredToken = z.infer<typeof storedTokenSchema>;

export const tokenResponseSchema = z.object({
  access_token: z.string().min(1).max(4096),
  refresh_token: z.string().min(1).max(4096).optional(),
  expires_in: z.coerce.number().int().positive().max(366 * 24 * 3600).optional(),
  scope: z.string().max(2000).optional(),
  api_domain: z.string().max(200).optional(),
  token_type: z.string().max(40).optional(),
});
export type TokenResponse = z.infer<typeof tokenResponseSchema>;
