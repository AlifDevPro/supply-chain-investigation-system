import { AlertTriangle, Check, Clock, type LucideIcon } from "lucide-react";
import type { StatusTone } from "@/components/status/chip";
import type { ConnectionView } from "./types";

const ERROR_TEXT: Record<string, string> = {
  authorization_denied: "The provider rejected the stored access. Reconnect the account.",
  source_unavailable: "The provider was unavailable or rate limited. The next check will retry.",
  timeout: "The provider did not answer in time. The next check will retry.",
  validation_error: "The provider returned data that failed validation. Nothing from that check was stored.",
  internal_error: "The check failed on our side. Stored credentials may be unreadable; reconnecting fixes that.",
};

export function errorText(errorClass: string | null): string {
  return errorClass ? (ERROR_TEXT[errorClass] ?? "The last check failed.") : "";
}

export function zohoReceivesNeedReconnect(c: Pick<ConnectionView, "provider" | "scopes">): boolean {
  return c.provider === "zoho_inventory" && !c.scopes.some((scope) => scope.toLowerCase() === "ZohoInventory.purchasereceives.READ".toLowerCase());
}

export function zohoContactsNeedReconnect(c: Pick<ConnectionView, "provider" | "scopes">): boolean {
  return c.provider === "zoho_inventory" && !c.scopes.some((scope) => scope.toLowerCase() === "ZohoInventory.contacts.READ".toLowerCase());
}

/** Status is what was recorded: a stored grant, and the result of the last check. Never inferred health. */
export function connectionStatus(c: Pick<ConnectionView, "status" | "lastSyncAt" | "lastErrorClass">): { tone: StatusTone; Icon: LucideIcon; label: string } {
  if (c.status === "error") return { tone: "bad", Icon: AlertTriangle, label: "Check failed" };
  if (!c.lastSyncAt) return { tone: "wait", Icon: Clock, label: "Waiting for first check" };
  return { tone: "good", Icon: Check, label: "Connected" };
}
