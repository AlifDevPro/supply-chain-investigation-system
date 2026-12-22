import { canManageOrganization } from "@/lib/auth/roles";
import type { SessionUser } from "@/lib/auth/session-crypto";
import { statesMatch, type ConnectTransaction } from "./oauth";
import { isConnectableProvider, isZohoRegion, type ConnectableProviderId, type ZohoRegion } from "./providers/registry";

export type ConnectRefusal =
  | "sign_in"
  | "forbidden"
  | "unknown_provider"
  | "unconfigured"
  | "encryption_unconfigured"
  | "invalid_region"
  | "limited";

/** Who may start a connection, and to what. Enforced on the server before any redirect to a provider. */
export function checkConnectStart(input: {
  session: SessionUser | null;
  provider: string;
  region: string | null;
  providerConfigured: (provider: ConnectableProviderId) => boolean;
  vaultConfigured: boolean;
}): { ok: true; provider: ConnectableProviderId; region: ZohoRegion | null } | { ok: false; reason: ConnectRefusal } {
  if (!input.session) return { ok: false, reason: "sign_in" };
  if (!canManageOrganization(input.session.role)) return { ok: false, reason: "forbidden" };
  if (!isConnectableProvider(input.provider)) return { ok: false, reason: "unknown_provider" };
  if (!input.vaultConfigured) return { ok: false, reason: "encryption_unconfigured" };
  if (!input.providerConfigured(input.provider)) return { ok: false, reason: "unconfigured" };
  if (input.provider === "zoho_inventory") {
    const region = input.region ?? "com";
    if (!isZohoRegion(region)) return { ok: false, reason: "invalid_region" };
    return { ok: true, provider: input.provider, region };
  }
  return { ok: true, provider: input.provider, region: null };
}

export type CallbackRefusal = "sign_in" | "forbidden" | "state" | "provider_mismatch" | "denied" | "missing_code";

/**
 * Validates a provider redirect. The signed transaction must exist, belong to the same provider, organization and
 * user as the current session (still a manager), and carry the matching state.
 */
export function checkCallback(input: {
  session: SessionUser | null;
  transaction: ConnectTransaction | null;
  provider: string;
  params: URLSearchParams;
}): { ok: true; transaction: ConnectTransaction; code: string } | { ok: false; reason: CallbackRefusal } {
  const { session, transaction, params } = input;
  if (!session) return { ok: false, reason: "sign_in" };
  if (!canManageOrganization(session.role)) return { ok: false, reason: "forbidden" };
  if (!transaction) return { ok: false, reason: "state" };
  if (transaction.provider !== input.provider) return { ok: false, reason: "provider_mismatch" };
  if (transaction.tenantId !== session.tenantId || transaction.userId !== session.userId) return { ok: false, reason: "state" };
  if (!statesMatch(transaction.state, params.get("state"))) return { ok: false, reason: "state" };
  if (params.get("error")) return { ok: false, reason: "denied" };
  const code = params.get("code");
  if (!code || code.length > 2048) return { ok: false, reason: "missing_code" };
  return { ok: true, transaction, code };
}
