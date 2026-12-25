import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { oauthOrigin } from "@/lib/auth/google-oauth";
import { getEnv } from "@/lib/env";
import { checkCallback } from "@/lib/integrations/connect-flow";
import { completeConnection, ConnectionError } from "@/lib/integrations/connections";
import { CONNECT_COOKIE, CONNECT_COOKIE_PATH, readConnectTransaction, redirectUri } from "@/lib/integrations/oauth";
import { logEvent } from "@/lib/log";
import { connectionServiceDeps, currentMember, getConnectorLimiter, getRuntime } from "@/lib/runtime";

function fail(reason: string, extra: Record<string, string> = {}): never {
  logEvent("info", "connector.connect.failed", { reason, ...extra });
  redirect(`/integrations?error=${reason}`);
}

export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const env = getEnv();
  const url = new URL(request.url);
  const jar = await cookies();
  const raw = jar.get(CONNECT_COOKIE)?.value;
  // Single use: the transaction cookie is cleared before anything else can fail.
  jar.set(CONNECT_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: CONNECT_COOKIE_PATH, maxAge: 0 });

  if (!env.SESSION_SECRET) fail("unconfigured");
  const runtime = await getRuntime();
  if (!runtime) fail("unconfigured");
  const deps = connectionServiceDeps(runtime);
  if (!deps) fail("encryption_unconfigured");
  if (!getConnectorLimiter().check(`connect-callback-${provider.slice(0, 40)}`).allowed) fail("limited");

  const session = await currentMember();
  const check = checkCallback({
    session,
    transaction: raw ? readConnectTransaction(raw, env.SESSION_SECRET) : null,
    provider,
    params: url.searchParams,
  });
  if (!check.ok) {
    if (check.reason === "sign_in") redirect("/login?next=/integrations");
    fail(check.reason);
  }
  const origin = oauthOrigin(url.origin);
  if (!origin) fail("origin");

  try {
    const row = await completeConnection(deps, check.transaction, check.code, redirectUri(origin, check.transaction.provider));
    redirect(`/integrations?connected=${encodeURIComponent(row.id)}`);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    if (error instanceof ConnectionError) {
      fail(error.reason, { provider: check.transaction.provider, errorClass: error.errorClass, ...(error.detail ? { detail: error.detail } : {}) });
    }
    fail("exchange_failed", { provider: check.transaction.provider, errorClass: error instanceof Error ? error.name : "unknown" });
  }
}
