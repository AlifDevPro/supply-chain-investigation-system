"use server";

import { revalidatePath } from "next/cache";
import { apiKeyRequestSchema, ApiKeyAdminError, createOrganizationApiKey, revokeOrganizationApiKey } from "@/lib/auth/api-key-admin";
import { recordAccessEvent } from "@/lib/auth/access-events";
import { canManageOrganization } from "@/lib/auth/roles";
import { SessionError } from "@/lib/auth/session";
import { setAiEnabled } from "@/lib/assistant/service";
import { logEvent } from "@/lib/log";
import { getAccountStores, getConnectorLimiter, getRuntime, requireMember } from "@/lib/runtime";

export type ApiKeyActionState =
  | { status: "idle" }
  | { status: "error"; message: string }
  /** `key` is the plaintext, returned once and never stored or logged. */
  | { status: "created"; key: string; label: string; kind: "ingest" | "mcp" }
  | { status: "revoked" };

function failure(error: unknown, event: string): ApiKeyActionState {
  if (error instanceof SessionError) return { status: "error", message: "Sign in required." };
  if (error instanceof ApiKeyAdminError) return { status: "error", message: error.message };
  logEvent("error", event, { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
  return { status: "error", message: "The key could not be changed. Nothing was saved." };
}

export async function createApiKeyAction(_prev: ApiKeyActionState, formData: FormData): Promise<ApiKeyActionState> {
  try {
    const actor = await requireMember();
    if (!getConnectorLimiter().check(`api-key-${actor.userId}`).allowed) {
      return { status: "error", message: "Too many key changes. Wait a minute and try again." };
    }
    const parsed = apiKeyRequestSchema.safeParse({ kind: formData.get("kind"), label: formData.get("label") });
    if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid key request." };
    const { orgs } = await getAccountStores();
    const { row, key } = await createOrganizationApiKey(orgs, actor, parsed.data);
    logEvent("info", "api_key.created", { keyId: row.id, kind: row.kind, userId: actor.userId, tenantId: actor.tenantId });
    revalidatePath("/settings");
    return { status: "created", key, label: row.label, kind: row.kind };
  } catch (error) {
    return failure(error, "api_key.create_failed");
  }
}

export async function revokeApiKeyAction(_prev: ApiKeyActionState, formData: FormData): Promise<ApiKeyActionState> {
  try {
    const actor = await requireMember();
    const keyId = formData.get("keyId");
    if (typeof keyId !== "string" || !/^key-[0-9a-f]{16}$/.test(keyId)) return { status: "error", message: "Unknown key." };
    const { orgs } = await getAccountStores();
    await revokeOrganizationApiKey(orgs, actor, keyId);
    logEvent("info", "api_key.revoked", { keyId, userId: actor.userId, tenantId: actor.tenantId });
    revalidatePath("/settings");
    return { status: "revoked" };
  } catch (error) {
    return failure(error, "api_key.revoke_failed");
  }
}

export type AiSettingActionState = { status: "idle" } | { status: "error"; message: string } | { status: "saved"; enabled: boolean };

/** Managers only: turns Ask AI on or off for the organization. Checked here, not by hiding the control. */
export async function setAiEnabledAction(_prev: AiSettingActionState, formData: FormData): Promise<AiSettingActionState> {
  try {
    const actor = await requireMember();
    if (!canManageOrganization(actor.role)) return { status: "error", message: "Only a manager can change AI access." };
    if (!getConnectorLimiter().check(`ai-setting-${actor.userId}`).allowed) {
      return { status: "error", message: "Too many changes. Wait a minute and try again." };
    }
    const raw = formData.get("enabled");
    if (raw !== "true" && raw !== "false") return { status: "error", message: "Unknown setting." };
    const enabled = raw === "true";
    const runtime = await getRuntime();
    await setAiEnabled(runtime, actor, enabled);
    await recordAccessEvent(runtime.repo, actor.tenantId, enabled ? "ai.enabled" : "ai.disabled", {
      actor: actor.displayName.slice(0, 120),
      userId: actor.userId,
    });
    logEvent("info", enabled ? "ai.enabled" : "ai.disabled", { tenantId: actor.tenantId, userId: actor.userId });
    revalidatePath("/settings");
    revalidatePath("/assistant");
    return { status: "saved", enabled };
  } catch (error) {
    if (error instanceof SessionError) return { status: "error", message: "Sign in required." };
    logEvent("error", "ai.setting_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return { status: "error", message: "The setting could not be saved. Nothing was changed." };
  }
}
