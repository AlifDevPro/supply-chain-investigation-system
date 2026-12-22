import { randomBytes } from "node:crypto";
import { z } from "zod";
import { canManageOrganization, type Role } from "@/lib/auth/roles";
import type { ApiKeyKind, ApiKeyRow, OrganizationRepository } from "@/lib/store/organization-types";
import { generateApiKey } from "./api-keys";

export const MAX_ACTIVE_KEYS_PER_KIND = 5;

export const apiKeyRequestSchema = z.object({
  kind: z.enum(["ingest", "mcp"]),
  label: z
    .string()
    .trim()
    .min(2, "Give the key a label of at least 2 characters.")
    .max(60, "Keep the label under 60 characters."),
});

export class ApiKeyAdminError extends Error {
  constructor(
    readonly code: "forbidden" | "limit" | "not_found",
    message: string,
  ) {
    super(message);
    this.name = "ApiKeyAdminError";
  }
}

type Actor = { userId: string; tenantId: string; role: Role };

/**
 * Creates an organization key. The tenant comes from the signed-in actor, never from the request.
 * Returns the plaintext once; only the digest is stored.
 */
export async function createOrganizationApiKey(
  orgs: Pick<OrganizationRepository, "createApiKey" | "listApiKeys">,
  actor: Actor,
  request: { kind: ApiKeyKind; label: string },
  now: Date = new Date(),
): Promise<{ row: ApiKeyRow; key: string }> {
  if (!canManageOrganization(actor.role)) throw new ApiKeyAdminError("forbidden", "Only a manager can create API keys.");
  const active = (await orgs.listApiKeys(actor.tenantId)).filter((k) => k.kind === request.kind && !k.revokedAt);
  if (active.length >= MAX_ACTIVE_KEYS_PER_KIND) {
    throw new ApiKeyAdminError("limit", `Revoke an existing ${request.kind} key first (limit ${MAX_ACTIVE_KEYS_PER_KIND}).`);
  }
  const { key, digest } = generateApiKey(request.kind);
  const row: ApiKeyRow = {
    tenantId: actor.tenantId,
    id: `key-${randomBytes(8).toString("hex")}`,
    kind: request.kind,
    label: request.label,
    keyDigest: digest,
    createdBy: actor.userId,
    createdAt: now.toISOString(),
    revokedAt: null,
  };
  await orgs.createApiKey(row);
  return { row, key };
}

export async function revokeOrganizationApiKey(
  orgs: Pick<OrganizationRepository, "revokeApiKey">,
  actor: Actor,
  keyId: string,
  now: Date = new Date(),
): Promise<void> {
  if (!canManageOrganization(actor.role)) throw new ApiKeyAdminError("forbidden", "Only a manager can revoke API keys.");
  const revoked = await orgs.revokeApiKey(actor.tenantId, keyId, now.toISOString());
  if (!revoked) throw new ApiKeyAdminError("not_found", "That key was not found or is already revoked.");
}
