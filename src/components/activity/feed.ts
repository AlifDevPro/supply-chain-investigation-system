import { eventActionLabel } from "@/lib/derive/audit";
import { STAGE_LABELS, type InvestigationEvent } from "@/lib/domain/events";
import type { SourceType } from "@/lib/domain/evidence";
import type { SignalRecord } from "@/lib/domain/processing";
import { INFORMATION_SOURCE_SYSTEM } from "@/lib/information/gaps";
import { providerById } from "@/lib/integrations/providers/registry";
import { describeActivity, type ActivityTone } from "@/components/integrations/activity-text";

export type FeedSource =
  | { kind: "provider"; name: string; logo: string }
  | { kind: "api" | "manual" | "team" | "system"; name: string };

/** One readable row of Live Activity: a message and what became of it, or one update not tied to a message. */
export interface FeedItem {
  id: string;
  /** Server time of the latest recorded event for this row (or when the signal was received). */
  at: string;
  source: FeedSource;
  title: string;
  /** What kind of record it was, e.g. "Supplier email". */
  kind: string | null;
  text: string;
  tone: ActivityTone;
  link: { href: string; label: string } | null;
  caseId: string | null;
  signalId: string | null;
  /** Opens the step-by-step trace; null for connection updates. */
  correlationId: string | null;
  /** True for rows from connected sources and tools; used by the "Connected sources" filter. */
  integration: boolean;
  /** Recorded events behind this row. */
  steps: number;
}

export const KIND_LABEL: Record<SourceType, string> = {
  supplier_email: "Supplier email",
  erp_purchase_order: "Purchase order",
  inventory_balance: "Inventory balance",
  inventory_reservation: "Stock reservation",
  production_order: "Production order",
  shipment: "Shipment",
  quality_record: "Quality record",
  manual_report: "Manual report",
};

/** Updates with nothing to say on their own, or that belong to a member's private Ask AI history. */
const HIDDEN = new Set<string>(["connector.poll_started", "assistant.answered", "assistant.failed"]);

type Outcome = Pick<FeedItem, "text" | "tone" | "link">;

const caseLink = (caseId: string | null) => (caseId ? { href: `/investigations/${encodeURIComponent(caseId)}`, label: caseId } : null);

export function signalSource(signal: Pick<SignalRecord, "sourceSystem" | "sourceType">): FeedSource {
  const provider = signal.sourceSystem ? providerById(signal.sourceSystem) : undefined;
  if (provider) return { kind: "provider", name: provider.name, logo: provider.logo };
  if (signal.sourceSystem === INFORMATION_SOURCE_SYSTEM) return { kind: "team", name: "Your team" };
  if (signal.sourceType === "manual_report") return { kind: "manual", name: "Manual report" };
  return { kind: "api", name: signal.sourceSystem ?? "Ingest API" };
}

/** What one event means for its row, or null when it does not change what the row says. */
function eventOutcome(e: InvestigationEvent, signal: SignalRecord | null): Outcome | null {
  const id = e.caseId;
  switch (e.type) {
    case "signal.received":
      return { text: "Received. Being checked.", tone: "muted", link: null };
    case "triage.completed":
      return signal?.triageOutcome === "irrelevant" ? { text: "Not a supply disruption, so no case was opened.", tone: "muted", link: null } : null;
    case "signal.held_for_review":
      return { text: "Held for a person to review.", tone: "wait", link: { href: "/review", label: "Review" } };
    case "investigation.created":
      return { text: id ? `Opened investigation ${id}.` : "Opened an investigation.", tone: "good", link: caseLink(id) };
    case "investigation.updated":
      return { text: id ? `Added to investigation ${id}.` : "Added to an investigation.", tone: "good", link: caseLink(id) };
    case "investigation.needs_review":
      return { text: id ? `Investigation ${id} is waiting for review.` : "Waiting for review.", tone: "wait", link: caseLink(id) };
    case "information.requested":
      return { text: "Couldn't be verified. Your team was asked for more information.", tone: "wait", link: { href: "/review#information", label: "Answer" } };
    case "information.provided":
      return { text: "Your team answered. The investigation was updated.", tone: "good", link: caseLink(id) };
    case "information.closed":
      return { text: "The information request was closed.", tone: "muted", link: caseLink(id) };
    case "review.completed":
      return { text: "Reviewed by your team.", tone: "good", link: caseLink(id) };
    case "action.approved":
      return { text: "An action was approved.", tone: "good", link: caseLink(id) };
    case "action.execution_completed":
      return { text: "The approved action was carried out.", tone: "good", link: caseLink(id) };
    case "action.execution_failed":
      return { text: "The approved action failed.", tone: "bad", link: caseLink(id) };
    case "outcome.verified":
      return { text: "The outcome was verified.", tone: "good", link: caseLink(id) };
    case "extraction.failed":
      return null;
    default:
      return e.status === "failed" ? { text: `Failed at ${STAGE_LABELS[e.stage].toLowerCase()}.`, tone: "bad", link: caseLink(id) } : null;
  }
}

function signalOutcome(signal: SignalRecord, oldestFirst: InvestigationEvent[]): Outcome {
  if (signal.processingStatus === "rejected") return { text: "Not accepted. The message failed validation.", tone: "bad", link: null };
  if (signal.processingStatus === "duplicate") return { text: "Already received earlier. Nothing new to do.", tone: "muted", link: null };
  let outcome: Outcome | null = null;
  for (const e of oldestFirst) outcome = eventOutcome(e, signal) ?? outcome;
  if (outcome) return outcome;
  if (signal.processingStatus === "held_for_review") return { text: "Held for a person to review.", tone: "wait", link: { href: "/review", label: "Review" } };
  if (signal.caseId) return { text: `Linked to investigation ${signal.caseId}.`, tone: "good", link: caseLink(signal.caseId) };
  if (signal.triageOutcome === "irrelevant") return { text: "Not a supply disruption, so no case was opened.", tone: "muted", link: null };
  return { text: "Received.", tone: "muted", link: null };
}

const byTimeDesc = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
const byTimeAsc = (a: InvestigationEvent, b: InvestigationEvent) => a.occurredAt.localeCompare(b.occurredAt);

/**
 * Builds the readable Live Activity feed from persisted events and signals: one row per received message with what
 * became of it, plus one row per connection update or case update not tied to a message. Nothing is shown that an
 * event or signal record does not state; the per-step trace stays available for each message.
 */
export function buildActivityFeed(events: readonly InvestigationEvent[], signals: readonly SignalRecord[]): FeedItem[] {
  const byCorrelation = new Map(signals.map((s) => [s.correlationId, s]));
  const byId = new Map(signals.map((s) => [s.id, s]));
  const signalEvents = new Map<string, InvestigationEvent[]>(signals.map((s) => [s.id, []]));
  const others = new Map<string, InvestigationEvent[]>();
  const items: FeedItem[] = [];

  for (const e of events) {
    if (HIDDEN.has(e.type)) continue;
    const signal = byCorrelation.get(e.correlationId) ?? (e.signalId ? byId.get(e.signalId) : undefined);
    if (signal) {
      if (e.type !== "connector.message_received") signalEvents.get(signal.id)!.push(e);
      continue;
    }
    if (e.stage === "integration") {
      if (e.type === "connector.poll_completed" && e.metadata.labelFound !== false && e.status !== "failed") continue;
      const line = describeActivity(e);
      if (!line) continue;
      const provider = typeof e.metadata.connector === "string" ? providerById(e.metadata.connector) : undefined;
      items.push({
        id: e.id,
        at: e.occurredAt,
        source: provider ? { kind: "provider", name: provider.name, logo: provider.logo } : { kind: "system", name: line.source },
        title: line.subject ?? (provider ? `${provider.name} connection` : line.source),
        kind: e.type === "connector.message_received" ? "Message" : "Connection",
        text: line.text,
        tone: line.tone,
        link: line.link,
        caseId: typeof e.metadata.caseId === "string" ? e.metadata.caseId : null,
        signalId: e.signalId,
        correlationId: null,
        integration: true,
        steps: 1,
      });
      continue;
    }
    const group = others.get(e.correlationId);
    if (group) group.push(e);
    else others.set(e.correlationId, [e]);
  }

  for (const signal of signals) {
    const evs = signalEvents.get(signal.id)!.sort(byTimeAsc);
    const caseId = signal.caseId ?? [...evs].reverse().find((e) => e.caseId)?.caseId ?? null;
    items.push({
      id: signal.id,
      at: evs.at(-1)?.occurredAt ?? signal.receivedAt,
      source: signalSource(signal),
      title: signal.label ?? "Untitled message",
      kind: signal.sourceType ? KIND_LABEL[signal.sourceType] : null,
      ...signalOutcome(signal, evs),
      caseId,
      signalId: signal.id,
      correlationId: signal.correlationId,
      integration: Boolean(signal.sourceSystem && providerById(signal.sourceSystem)),
      steps: evs.length,
    });
  }

  for (const [correlationId, evs] of others) {
    evs.sort(byTimeAsc);
    const last = evs.at(-1)!;
    const caseId = [...evs].reverse().find((e) => e.caseId)?.caseId ?? null;
    let outcome: Outcome | null = null;
    for (const e of evs) outcome = eventOutcome(e, null) ?? outcome;
    const actor = typeof last.metadata.actor === "string" && last.metadata.actor.trim() ? last.metadata.actor : null;
    items.push({
      id: correlationId,
      at: last.occurredAt,
      source: actor ? { kind: "team", name: actor } : { kind: "system", name: "System" },
      title: caseId ? `Investigation ${caseId}` : eventActionLabel(last),
      kind: caseId ? "Case update" : STAGE_LABELS[last.stage],
      ...(outcome ?? {
        text: last.status === "failed" ? `${eventActionLabel(last)}: failed.` : `${eventActionLabel(last)}.`,
        tone: last.status === "failed" ? "bad" : "muted",
        link: caseLink(caseId),
      }),
      caseId,
      signalId: null,
      correlationId,
      integration: last.stage === "integration",
      steps: evs.length,
    });
  }

  return items.sort(byTimeDesc);
}
