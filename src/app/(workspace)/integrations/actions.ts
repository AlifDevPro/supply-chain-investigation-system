"use server";

import { revalidatePath } from "next/cache";
import { recordAccessEvent } from "@/lib/auth/access-events";
import { canManageOrganization } from "@/lib/auth/roles";
import { ConnectionError, disconnectConnection, syncConnection } from "@/lib/integrations/connections";
import { deleteOrgOAuthClient, OAuthAppError, orgOAuthClientSchema, saveOrgOAuthClient } from "@/lib/integrations/oauth-clients";
import { sanitizeLabel } from "@/lib/integrations/providers/gmail";
import { isConnectableProvider } from "@/lib/integrations/providers/registry";
import { logEvent } from "@/lib/log";
import { connectionServiceDeps, connectionSyncDeps, currentMember, forTenant, getConnectorLimiter, getRuntime } from "@/lib/runtime";
import type { ConnectorRunView } from "@/components/integrations/types";
import type { InvestigationEvent } from "@/lib/domain/events";

export type IntegrationActionState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; message: string };

const CONNECTION_ID = /^CON-[a-f0-9]{16}$/;

type Manager = { ok: true; userId: string; tenantId: string } | { ok: false; message: string };

async function requireManager(): Promise<Manager> {
  const runtime = await getRuntime();
  if (!runtime) return { ok: false, message: "No store is configured." };
  const user = await currentMember();
  if (!user) return { ok: false, message: "Sign in required." };
  if (!canManageOrganization(user.role)) return { ok: false, message: "Only a manager can change connected sources." };
  return { ok: true, userId: user.userId, tenantId: user.tenantId };
}

function connectionIdFrom(formData: FormData): string | null {
  const id = formData.get("connectionId");
  return typeof id === "string" && CONNECTION_ID.test(id) ? id : null;
}

function refresh() {
  revalidatePath("/integrations");
  revalidatePath("/live-activity");
  revalidatePath("/overview");
}

export async function syncNow(_prev: IntegrationActionState, formData: FormData): Promise<IntegrationActionState> {
  try {
    const actor = await requireManager();
    if (!actor.ok) return { status: "error", message: actor.message };
    const id = connectionIdFrom(formData);
    if (!id) return { status: "error", message: "Unknown connection." };
    if (!getConnectorLimiter().check(`sync-${actor.userId}`).allowed) {
      return { status: "error", message: "Too many syncs. Wait a minute and try again." };
    }
    const runtime = forTenant((await getRuntime())!, actor.tenantId);
    const deps = connectionSyncDeps(runtime);
    if (!deps) return { status: "error", message: "Token encryption is not configured on the server." };
    const row = await runtime.connections.get(actor.tenantId, id);
    if (!row || row.status === "revoked") return { status: "error", message: "Connection not found." };
    const { run } = await syncConnection(deps, row, actor.userId);
    refresh();
    if (run.status === "failed") return { status: "error", message: `Sync failed (${run.errorClass ?? "unknown error"}). See the run history.` };
    const dup = Number(run.metadata.signalsDuplicate ?? 0);
    return {
      status: "done",
      message: `Sync completed: ${run.signalsIngested} new signal(s)${dup ? `, ${dup} already received` : ""}${run.metadata.moreAvailable ? ". More records are waiting; sync again to continue" : ""}.`,
    };
  } catch (error) {
    logEvent("error", "connector.sync.action_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The sync could not be run." };
  }
}

export async function disconnectSource(_prev: IntegrationActionState, formData: FormData): Promise<IntegrationActionState> {
  try {
    const actor = await requireManager();
    if (!actor.ok) return { status: "error", message: actor.message };
    const id = connectionIdFrom(formData);
    if (!id) return { status: "error", message: "Unknown connection." };
    const deps = connectionServiceDeps((await getRuntime())!);
    if (!deps) return { status: "error", message: "Token encryption is not configured on the server." };
    const { providerRevoked } = await disconnectConnection(deps, actor.tenantId, id, actor.userId);
    refresh();
    return {
      status: "done",
      message: providerRevoked
        ? "Disconnected. Access was revoked at the provider and the stored token was erased."
        : "Disconnected and the stored token was erased. The provider could not confirm revocation; remove the app from the account's security settings to be sure.",
    };
  } catch (error) {
    if (error instanceof ConnectionError && error.reason === "not_found") return { status: "error", message: "Connection not found." };
    logEvent("error", "connector.disconnect.failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The source could not be disconnected." };
  }
}

export async function updateGmailLabel(_prev: IntegrationActionState, formData: FormData): Promise<IntegrationActionState> {
  try {
    const actor = await requireManager();
    if (!actor.ok) return { status: "error", message: actor.message };
    const id = connectionIdFrom(formData);
    const raw = formData.get("label");
    if (!id || typeof raw !== "string") return { status: "error", message: "Unknown connection." };
    const label = raw.trim();
    if (sanitizeLabel(label) !== label) {
      return { status: "error", message: "Use 1–60 letters, numbers, spaces, dots, dashes, underscores or slashes." };
    }
    const runtime = (await getRuntime())!;
    const row = await runtime.connections.get(actor.tenantId, id);
    if (!row || row.provider !== "gmail" || row.status === "revoked") return { status: "error", message: "Connection not found." };
    // A different label is a different message set, so the next sync restarts from a bounded initial scan.
    await runtime.connections.updateSettings(actor.tenantId, id, { ...row.settings, label }, new Date().toISOString(), {
      resetCursor: label !== row.settings.label,
    });
    logEvent("info", "connector.settings.updated", { connectionId: id, userId: actor.userId });
    refresh();
    return { status: "done", message: `Syncs now read the “${label}” label.` };
  } catch (error) {
    logEvent("error", "connector.settings.failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The label could not be saved." };
  }
}

function oauthAppFailure(error: unknown, event: string): IntegrationActionState {
  if (error instanceof OAuthAppError) return { status: "error", message: error.message };
  logEvent("error", event, { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
  return { status: "error", message: "The OAuth app could not be changed. Nothing was saved." };
}

/** Saves the organization's own OAuth app. The secret is sealed server-side and never sent back to the browser. */
export async function saveOAuthApp(_prev: IntegrationActionState, formData: FormData): Promise<IntegrationActionState> {
  try {
    const user = await currentMember();
    if (!user) return { status: "error", message: "Sign in required." };
    if (!getConnectorLimiter().check(`oauth-app-${user.userId}`).allowed) return { status: "error", message: "Too many changes. Wait a minute." };
    const parsed = orgOAuthClientSchema.safeParse({
      provider: formData.get("provider"),
      clientId: formData.get("clientId"),
      clientSecret: formData.get("clientSecret"),
    });
    if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the client ID and secret." };
    const runtime = (await getRuntime())!;
    await saveOrgOAuthClient(runtime.organizations, runtime.vault, user, parsed.data);
    await recordAccessEvent(runtime.repo, user.tenantId, "oauth_app.saved", { actor: user.displayName.slice(0, 120), provider: parsed.data.provider });
    logEvent("info", "oauth_app.saved", { provider: parsed.data.provider, userId: user.userId, tenantId: user.tenantId });
    refresh();
    return { status: "done", message: "Saved. Connect now uses your app." };
  } catch (error) {
    return oauthAppFailure(error, "oauth_app.save_failed");
  }
}

export async function removeOAuthApp(_prev: IntegrationActionState, formData: FormData): Promise<IntegrationActionState> {
  try {
    const user = await currentMember();
    if (!user) return { status: "error", message: "Sign in required." };
    const provider = formData.get("provider");
    if (typeof provider !== "string" || !isConnectableProvider(provider)) return { status: "error", message: "Unknown provider." };
    const runtime = (await getRuntime())!;
    await deleteOrgOAuthClient(runtime.organizations, runtime.connections, user, provider);
    await recordAccessEvent(runtime.repo, user.tenantId, "oauth_app.removed", { actor: user.displayName.slice(0, 120), provider });
    logEvent("info", "oauth_app.removed", { provider, userId: user.userId, tenantId: user.tenantId });
    refresh();
    return { status: "done", message: "Removed. Connect uses the platform app when one is configured." };
  } catch (error) {
    return oauthAppFailure(error, "oauth_app.remove_failed");
  }
}

export type IntegrationActivitySnapshot = {
  asOf: string;
  runs: ConnectorRunView[];
  events: InvestigationEvent[];
};

/** Lightweight snapshot for the Integrations poll, always scoped to the signed-in organization. */
export async function fetchIntegrationActivity(): Promise<IntegrationActivitySnapshot | { error: string }> {
  try {
    const base = await getRuntime();
    if (!base) return { error: "No store is configured." };
    const user = await currentMember();
    if (!user) return { error: "Sign in required." };
    const runtime = forTenant(base, user.tenantId);
    const [runs, events] = await Promise.all([
      runtime.integrations.listConnectorRuns(user.tenantId, { limit: 20 }),
      runtime.repo.listEvents(user.tenantId, { limit: 100 }),
    ]);
    return {
      asOf: new Date().toISOString(),
      runs: runs.map((r) => ({
        id: r.id, connectionId: r.connectionId, connectorId: r.connectorId, status: r.status, at: r.at, durationMs: r.durationMs,
        signalsIngested: r.signalsIngested, errorClass: r.errorClass, httpStatusClass: r.httpStatusClass, metadata: r.metadata,
      })),
      events: events.filter((e) => e.stage === "integration").slice(0, 30),
    };
  } catch {
    return { error: "Activity is unavailable." };
  }
}
