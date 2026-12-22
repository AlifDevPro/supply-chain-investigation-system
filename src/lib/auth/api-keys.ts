import { createHash, randomBytes } from "node:crypto";
import type { ApiKeyKind, OrganizationRepository } from "@/lib/store/organization-types";

const KEY_SHAPE = /^sci_(ingest|mcp)_[A-Za-z0-9_-]{43}$/;

export function apiKeyDigest(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/** A new random key. The plaintext is returned once; only its digest is stored. */
export function generateApiKey(kind: ApiKeyKind): { key: string; digest: string } {
  const key = `sci_${kind}_${randomBytes(32).toString("base64url")}`;
  return { key, digest: apiKeyDigest(key) };
}

/**
 * Maps a presented bearer key to its organization. Malformed keys are rejected before any lookup.
 * The lookup is by SHA-256 digest, so timing does not reveal how much of a key matched.
 */
export async function resolveApiKeyTenant(
  orgs: Pick<OrganizationRepository, "findActiveApiKey">,
  kind: ApiKeyKind,
  presented: string,
): Promise<string | null> {
  if (!KEY_SHAPE.test(presented) || !presented.startsWith(`sci_${kind}_`)) return null;
  const row = await orgs.findActiveApiKey(apiKeyDigest(presented), kind);
  return row?.tenantId ?? null;
}
