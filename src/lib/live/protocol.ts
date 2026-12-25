/** Messages the live socket may send. No message bodies, secrets, or source payloads. */
export type LiveNotice = {
  id: string;
  sequence: number;
  type: string;
  occurredAt: string;
};

export type LiveMessage =
  | { type: "hello"; sequence: number }
  | { type: "events"; events: LiveNotice[] }
  | { type: "error"; error: "signed_out" | "unavailable" };

const HIDDEN = new Set(["assistant.answered", "assistant.failed", "connector.poll_started"]);

/** Events that must not wake other members: private Ask AI history, and empty poll starts. */
export function isLiveEvent(type: string): boolean {
  return !HIDDEN.has(type);
}

export function parseLiveMessage(raw: unknown): LiveMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { type?: unknown; sequence?: unknown; events?: unknown; error?: unknown };
  if (value.type === "hello" && typeof value.sequence === "number") return { type: "hello", sequence: value.sequence };
  if (value.type === "error" && (value.error === "signed_out" || value.error === "unavailable")) {
    return { type: "error", error: value.error };
  }
  if (value.type !== "events" || !Array.isArray(value.events)) return null;
  const events: LiveNotice[] = [];
  for (const item of value.events) {
    if (!item || typeof item !== "object") return null;
    const event = item as LiveNotice;
    if (typeof event.id !== "string" || typeof event.sequence !== "number" || typeof event.type !== "string" || typeof event.occurredAt !== "string") {
      return null;
    }
    events.push({ id: event.id, sequence: event.sequence, type: event.type, occurredAt: event.occurredAt });
  }
  return { type: "events", events };
}
