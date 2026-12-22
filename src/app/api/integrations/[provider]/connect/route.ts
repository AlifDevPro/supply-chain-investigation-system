import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { oauthOrigin } from "@/lib/auth/google-oauth";
import { getEnv } from "@/lib/env";
import { checkConnectStart } from "@/lib/integrations/connect-flow";
import { authorizationUrl, CONNECT_COOKIE, CONNECT_COOKIE_PATH, createConnectTransaction, redirectUri } from "@/lib/integrations/oauth";
import { logEvent } from "@/lib/log";
import { isConnectableProvider } from "@/lib/integrations/providers/registry";
import { currentMember, getConnectorLimiter, getRuntime, oauthClientResolver } from "@/lib/runtime";

export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const env = getEnv();
  const url = new URL(request.url);
  if (!env.SESSION_SECRET) redirect("/integrations?error=unconfigured");
  const runtime = await getRuntime();
  if (!runtime) redirect("/integrations?error=unconfigured");
  const session = await currentMember();
  const client = session && isConnectableProvider(provider) ? await oauthClientResolver(runtime).resolve(session.tenantId, provider) : null;
  const check = checkConnectStart({
    session,
    provider,
    region: url.searchParams.get("region"),
    providerConfigured: () => client !== null,
    vaultConfigured: runtime.vault !== null,
  });
  if (!check.ok) {
    if (check.reason === "sign_in") redirect("/login?next=/integrations");
    logEvent("info", "connector.connect.refused", { provider: provider.slice(0, 40), reason: check.reason });
    redirect(`/integrations?error=${check.reason}`);
  }
  if (!getConnectorLimiter().check(`connect-${session!.userId}`).allowed) redirect("/integrations?error=limited");
  const origin = oauthOrigin(url.origin);
  if (!origin) redirect("/integrations?error=origin");

  const { cookie, transaction, challenge } = createConnectTransaction(
    { provider: check.provider, tenantId: session!.tenantId, userId: session!.userId, region: check.region, credentialSource: client!.source },
    env.SESSION_SECRET,
  );
  const jar = await cookies();
  jar.set(CONNECT_COOKIE, cookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: CONNECT_COOKIE_PATH,
    maxAge: 600,
  });
  logEvent("info", "connector.connect.start", { provider: check.provider, userId: session!.userId, credentialSource: client!.source });
  redirect(
    authorizationUrl({
      provider: check.provider,
      client: client!,
      redirectUri: redirectUri(origin, check.provider),
      state: transaction.state,
      challenge,
      region: check.region,
    }),
  );
}
