import "server-only";
import { cache } from "react";
import type { SessionUser } from "@/lib/auth/session-crypto";
import { forTenant, getRuntime, type Runtime } from "@/lib/runtime-base";

export {
  assistantServiceDeps,
  connectionServiceDeps,
  connectionSyncDeps,
  forTenant,
  getAccountStores,
  getAssistantLimiter,
  getConnectorLimiter,
  getLimiters,
  getLoginLimiter,
  getMcpLimiter,
  getOperatorLimiter,
  getRuntime,
  getSignupLimiter,
  getTenantRuntime,
  investigationDeps,
  mcpHostDeps,
  oauthClientResolver,
  type BaseRuntime,
  type Runtime,
  type StoreMode,
} from "@/lib/runtime-base";

export class NoSessionError extends Error {}

/**
 * The signed-in member, re-read from the store once per request. The cookie only proves who signed in: a removed
 * member (disabled) or a deleted account gets null, and the role and name always come from the database.
 */
export const currentMember = cache(async (): Promise<SessionUser | null> => {
  const { readSession } = await import("@/lib/auth/session");
  const session = await readSession();
  if (!session) return null;
  const runtime = await getRuntime();
  const stored = await runtime.governance.getUserById(session.tenantId, session.userId);
  if (!stored || stored.disabledAt) return null;
  return { ...session, role: stored.role, displayName: stored.displayName, email: stored.email };
});

/** Like `currentMember`, for server actions: throws SessionError when there is no active member. */
export async function requireMember(): Promise<SessionUser> {
  const member = await currentMember();
  if (!member) {
    const { SessionError } = await import("@/lib/auth/session");
    throw new SessionError("Sign in required.");
  }
  return member;
}

/** The runtime for the signed-in member's organization. Throws NoSessionError without an active member. */
export async function getSessionRuntime(): Promise<Runtime> {
  const member = await currentMember();
  if (!member) throw new NoSessionError("Sign in required.");
  return forTenant(await getRuntime(), member.tenantId);
}
