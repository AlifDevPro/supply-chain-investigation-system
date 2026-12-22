import { AlertTriangle, Check, Clock, type LucideIcon } from "lucide-react";
import type { StatusTone } from "@/components/status/chip";
import type { ConnectionView } from "./types";

const ERROR_TEXT: Record<string, string> = {
  authorization_denied: "The provider rejected the stored access. Reconnect the account.",
  source_unavailable: "The provider was unavailable or rate limited. The next sync will retry.",
  timeout: "The provider did not answer in time. The next sync will retry.",
  validation_error: "The provider returned data that failed validation. Nothing from that sync was stored.",
  internal_error: "The sync failed on our side. Stored credentials may be unreadable; reconnecting fixes that.",
};

export function errorText(errorClass: string | null): string {
  return errorClass ? (ERROR_TEXT[errorClass] ?? "The last sync failed.") : "";
}

/** Status is what was recorded: a stored grant, and the result of the last sync. Never inferred health. */
export function connectionStatus(c: Pick<ConnectionView, "status" | "lastSyncAt" | "lastErrorClass">): { tone: StatusTone; Icon: LucideIcon; label: string } {
  if (c.status === "error") return { tone: "bad", Icon: AlertTriangle, label: "Last sync failed" };
  if (!c.lastSyncAt) return { tone: "wait", Icon: Clock, label: "Not synced yet" };
  return { tone: "good", Icon: Check, label: "Last sync completed" };
}
