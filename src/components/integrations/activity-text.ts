import type { InvestigationEvent } from "@/lib/domain/events";
import { providerById } from "@/lib/integrations/providers/registry";
import { errorText } from "./connection-status";

export type ActivityTone = "good" | "wait" | "muted" | "bad";

export interface ActivityLine {
  /** Provider name, e.g. "Gmail". */
  source: string;
  /** What was read: a message subject, or null for connection-level events. */
  subject: string | null;
  /** One plain sentence about what happened. */
  text: string;
  tone: ActivityTone;
  link: { href: string; label: string } | null;
}

type Metadata = InvestigationEvent["metadata"];

const str = (m: Metadata, key: string) => (typeof m[key] === "string" ? (m[key] as string) : null);
const num = (m: Metadata, key: string) => (typeof m[key] === "number" ? (m[key] as number) : null);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function sourceOf(m: Metadata): string {
  const id = str(m, "connector");
  return id ? (providerById(id)?.name ?? id) : (str(m, "tool") ?? "Source");
}

const MESSAGE_TEXT: Record<string, { text: string; tone: ActivityTone }> = {
  case_opened: { text: "Received. Opened an investigation.", tone: "good" },
  case_updated: { text: "Received. Added to an existing investigation.", tone: "good" },
  needs_information: { text: "Received, but it could not be verified. Your team was asked for more information.", tone: "wait" },
  held_for_review: { text: "Received. Held for a person to review.", tone: "wait" },
  not_relevant: { text: "Received. Not a supply disruption, so no case was opened.", tone: "muted" },
  already_received: { text: "Skipped. This message was already received earlier.", tone: "muted" },
  rejected: { text: "Not received. The message failed validation and was stored as rejected.", tone: "bad" },
  investigation_failed: { text: "Received, but the investigation failed. It can be re-run from Live Activity.", tone: "bad" },
};

function messageLink(result: string, m: Metadata): ActivityLine["link"] {
  const caseId = str(m, "caseId");
  if (result === "needs_information") return { href: "/review#information", label: "Answer" };
  if (caseId && (result === "case_opened" || result === "case_updated")) return { href: `/investigations/${encodeURIComponent(caseId)}`, label: caseId };
  if (result === "held_for_review") return { href: "/review", label: "Review" };
  return null;
}

function checkedText(e: InvestigationEvent): { text: string; tone: ActivityTone } {
  const m = e.metadata;
  const label = str(m, "label");
  if (m.labelFound === false) {
    return { text: `Label "${label ?? "INBOX"}" was not found in Gmail. Create it, or set the label to INBOX in the connection details.`, tone: "bad" };
  }
  const messages = num(m, "messages");
  const records = (num(m, "recordsInserted") ?? 0) + (num(m, "recordsUpdated") ?? 0);
  if (str(m, "connector") === "gmail" || messages !== null) {
    const where = label === "INBOX" ? " in the inbox" : label ? ` in "${label}"` : "";
    if (!messages) return { text: `Checked. No new mail${where}.`, tone: "muted" };
    const parts = [`${num(m, "signalsIngested") ?? 0} received`];
    const dup = num(m, "signalsDuplicate");
    if (dup) parts.push(`${dup} already received`);
    const unreadable = num(m, "unreadable");
    if (unreadable) parts.push(`${unreadable} unreadable`);
    return { text: `Checked. Found ${plural(messages, "new message")}${where}: ${parts.join(", ")}.`, tone: "good" };
  }
  const signals = num(m, "signalsIngested") ?? 0;
  if (records === 0 && signals === 0) return { text: "Checked. No changes.", tone: "muted" };
  return { text: `Checked. ${plural(records, "record")} changed, ${plural(signals, "signal")} received.`, tone: "good" };
}

/**
 * Turns one persisted integration event into a sentence for the activity log. Returns null for events that add
 * nothing on their own (a check starting). Only safe metadata is used: provider, subject, counts and outcomes.
 */
export function describeActivity(e: InvestigationEvent): ActivityLine | null {
  const m = e.metadata;
  const source = sourceOf(m);
  switch (e.type) {
    case "connector.poll_started":
      return null;
    case "connector.message_received": {
      const result = str(m, "result") ?? "";
      const known = MESSAGE_TEXT[result] ?? { text: "Read.", tone: "muted" as const };
      return { source, subject: str(m, "subject"), ...known, link: messageLink(result, m) };
    }
    case "connector.poll_completed":
      return { source, subject: null, ...checkedText(e), link: null };
    case "connector.poll_failed":
      return { source, subject: null, text: `Check failed. ${errorText(e.errorClass)}`, tone: "bad", link: null };
    case "connector.connected":
      return { source, subject: null, text: "Connected. New items will be checked automatically.", tone: "good", link: null };
    case "connector.disconnected":
      return { source, subject: null, text: "Disconnected. Nothing more will be read.", tone: "muted", link: null };
    default:
      return { source, subject: null, text: e.status === "failed" ? "Failed." : "Recorded.", tone: e.status === "failed" ? "bad" : "muted", link: null };
  }
}
