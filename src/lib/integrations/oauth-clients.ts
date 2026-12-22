import { z } from "zod";
import type { AppEnv } from "@/lib/env";
import { canManageOrganization, type Role } from "@/lib/auth/roles";
import type { ConnectionRepository, CredentialSource } from "@/lib/store/connection-types";
import type { OrganizationRepository, OrgOAuthClientRow } from "@/lib/store/organization-types";
import { TokenVaultError, type TokenVault } from "./crypto";
import type { OAuthClient } from "./oauth";
import type { ConnectableProviderId } from "./providers/registry";

export interface ResolvedOAuthClient extends OAuthClient {
  source: CredentialSource;
}

/**
 * Finds the OAuth app to use for an organization. Without `source` it uses the organization's own app when one
 * is saved (null if it cannot be unsealed: never a silent switch to the platform app), else the platform app.
 * With `source` (a callback or refresh for an existing grant) it returns exactly that app or null, so tokens are
 * never exchanged with a different client than the one that issued them.
 */
export interface OAuthClientResolver {
  resolve(tenantId: string, provider: ConnectableProviderId, source?: CredentialSource): Promise<ResolvedOAuthClient | null>;
}

export class OAuthAppError extends Error {
  constructor(
    readonly code: "forbidden" | "vault_unavailable" | "in_use" | "not_found",
    message: string,
  ) {
    super(message);
    this.name = "OAuthAppError";
  }
}

export function platformClients(env: AppEnv): Record<ConnectableProviderId, OAuthClient | null> {
  return {
    gmail: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : null,
    zoho_inventory: env.ZOHO_CLIENT_ID && env.ZOHO_CLIENT_SECRET ? { clientId: env.ZOHO_CLIENT_ID, clientSecret: env.ZOHO_CLIENT_SECRET } : null,
  };
}

/** Binds a sealed client secret to its organization and provider so a ciphertext cannot be replayed elsewhere. */
export function oauthClientAad(tenantId: string, provider: ConnectableProviderId): string {
  return `sci:oauth-client:${tenantId}:${provider}`;
}

export function createOAuthClientResolver(deps: {
  platform: Record<ConnectableProviderId, OAuthClient | null>;
  orgs: Pick<OrganizationRepository, "getOAuthClient">;
  vault: TokenVault | null;
}): OAuthClientResolver {
  /** `saved` is true when the organization has an app on file, even if it cannot be unsealed right now. */
  async function organizationClient(tenantId: string, provider: ConnectableProviderId): Promise<{ saved: boolean; client: ResolvedOAuthClient | null }> {
    const row = await deps.orgs.getOAuthClient(tenantId, provider);
    if (!row) return { saved: false, client: null };
    if (!deps.vault) return { saved: true, client: null };
    try {
      const clientSecret = deps.vault.decrypt(row.secretCiphertext, oauthClientAad(tenantId, provider));
      return { saved: true, client: { clientId: row.clientId, clientSecret, source: "organization" } };
    } catch (error) {
      if (error instanceof TokenVaultError) return { saved: true, client: null };
      throw error;
    }
  }
  function platformClient(provider: ConnectableProviderId): ResolvedOAuthClient | null {
    const client = deps.platform[provider];
    return client ? { ...client, source: "platform" } : null;
  }
  return {
    async resolve(tenantId, provider, source) {
      if (source === "platform") return platformClient(provider);
      const own = await organizationClient(tenantId, provider);
      if (source === "organization" || own.saved) return own.client;
      return platformClient(provider);
    },
  };
}

/** A resolver over fixed clients, for tests and tools that never read organization apps. */
export function staticClientResolver(clients: Partial<Record<ConnectableProviderId, OAuthClient | null>>): OAuthClientResolver {
  return {
    async resolve(_tenantId, provider, source) {
      const client = clients[provider];
      if (!client || source === "organization") return null;
      return { ...client, source: "platform" };
    },
  };
}

export const orgOAuthClientSchema = z.object({
  provider: z.enum(["gmail", "zoho_inventory"]),
  clientId: z
    .string()
    .trim()
    .min(10, "The client ID looks too short.")
    .max(200)
    .regex(/^[A-Za-z0-9._-]+$/, "The client ID has unexpected characters."),
  clientSecret: z.string().trim().min(10, "The client secret looks too short.").max(400),
});
export type OrgOAuthClientInput = z.infer<typeof orgOAuthClientSchema>;

type Actor = { userId: string; tenantId: string; role: Role };

/** Seals and stores an organization's own OAuth app. The secret is never returned by any read path. */
export async function saveOrgOAuthClient(
  orgs: Pick<OrganizationRepository, "upsertOAuthClient">,
  vault: TokenVault | null,
  actor: Actor,
  input: OrgOAuthClientInput,
  now: Date = new Date(),
): Promise<OrgOAuthClientRow> {
  if (!canManageOrganization(actor.role)) throw new OAuthAppError("forbidden", "Only a manager can change OAuth apps.");
  if (!vault) throw new OAuthAppError("vault_unavailable", "Set INTEGRATIONS_ENCRYPTION_KEY on the server first.");
  const { ciphertext, keyVersion } = vault.encrypt(input.clientSecret, oauthClientAad(actor.tenantId, input.provider));
  const row: OrgOAuthClientRow = {
    tenantId: actor.tenantId,
    provider: input.provider,
    clientId: input.clientId,
    secretCiphertext: ciphertext,
    keyVersion,
    updatedBy: actor.userId,
    updatedAt: now.toISOString(),
  };
  await orgs.upsertOAuthClient(row);
  return row;
}

/** Removes an organization's own app. Refused while a live connection still depends on it for token refresh. */
export async function deleteOrgOAuthClient(
  orgs: Pick<OrganizationRepository, "deleteOAuthClient">,
  connections: Pick<ConnectionRepository, "countUsingSource">,
  actor: Actor,
  provider: ConnectableProviderId,
): Promise<void> {
  if (!canManageOrganization(actor.role)) throw new OAuthAppError("forbidden", "Only a manager can change OAuth apps.");
  const inUse = await connections.countUsingSource(actor.tenantId, provider, "organization");
  if (inUse > 0) throw new OAuthAppError("in_use", `Disconnect the ${inUse} connection(s) using this app first.`);
  if (!(await orgs.deleteOAuthClient(actor.tenantId, provider))) throw new OAuthAppError("not_found", "No app is saved for this provider.");
}
