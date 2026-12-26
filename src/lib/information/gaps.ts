import { hasDisruptionLanguage, hasHedgedLanguage } from "@/lib/ingestion/triage";
import type { Retrieved } from "@/lib/investigation/retrieve";
import { mergeReferences, type CaseSignal } from "@/lib/investigation/signals";

export const INFO_GAPS_VERSION = "info-gaps.v1";

/** Source system of signals created from a team member's answer. */
export const INFORMATION_SOURCE_SYSTEM = "information-request";

export const GAP_KEYS = [
  "purchase_order_missing",
  "purchase_order_not_found",
  "supplier_unknown",
  "material_unknown",
  "quantity_missing",
  "delay_unconfirmed",
  "relevance_unclear",
] as const;
export type GapKey = (typeof GAP_KEYS)[number];

/** Answer fields a team member can fill. Each gap asks for exactly one. */
export const ANSWER_FIELDS = ["purchaseOrder", "supplier", "material", "quantity", "confirmation", "note"] as const;
export type AnswerField = (typeof ANSWER_FIELDS)[number];

export interface InformationGap {
  key: GapKey;
  field: AnswerField;
  /** The identifier the question is about (for example a purchase-order number that was not found). */
  subject: string | null;
  /** Rule-written question. AI phrasing may reword it but must keep `subject`. */
  question: string;
  why: string;
}

/** At most this many questions per request, so a request stays answerable in one sitting. */
export const MAX_QUESTIONS = 5;

const isAnswer = (s: CaseSignal) => s.sourceSystem === INFORMATION_SOURCE_SYSTEM;

function gap(key: GapKey, subject: string | null = null): InformationGap {
  switch (key) {
    case "purchase_order_missing":
      return {
        key, field: "purchaseOrder", subject,
        question: "Which purchase order does this message refer to?",
        why: "Without a purchase order the report cannot be matched to an order, a promised date or a quantity.",
      };
    case "purchase_order_not_found":
      return {
        key, field: "purchaseOrder", subject,
        question: `Purchase order ${subject} was not found in our records. What is the correct purchase-order number?`,
        why: "The promised date and ordered quantity cannot be confirmed until the order is found.",
      };
    case "supplier_unknown":
      return {
        key, field: "supplier", subject,
        question: "Which supplier sent this, and do we buy this material from them?",
        why: "The supplier could not be identified from a purchase order in our records.",
      };
    case "material_unknown":
      return {
        key, field: "material", subject,
        question: subject
          ? `Material ${subject} was not found in the material master. Which material code is affected?`
          : "Which material or order line is affected?",
        why: "Inventory and production impact cannot be calculated without the material.",
      };
    case "quantity_missing":
      return {
        key, field: "quantity", subject,
        question: "What quantity is affected, and in which unit?",
        why: "No quantity was reported and no order line confirms one, so a shortage cannot be estimated.",
      };
    case "delay_unconfirmed":
      return {
        key, field: "confirmation", subject,
        question: "Has the supplier confirmed this delay and the new date, or is it still tentative?",
        why: "The message uses tentative wording, so it cannot be treated as a confirmed delay.",
      };
    case "relevance_unclear":
      return {
        key, field: "note", subject,
        question: "We could not tell what problem this message reports. What happened?",
        why: "It mentions supply terms but no delay, shortage, quality or shipment problem we recognize. If it is not about your supply chain, mark it as not supply-related.",
      };
  }
}

const speaksOfDisruption = (s: CaseSignal) => hasDisruptionLanguage(s.normalized) || hasHedgedLanguage(s.normalized);

/**
 * Whether a held signal (no case) should ask the team for information: messages that talk about a disruption
 * or hedge about one, and emails the rules could not place at all (asked what happened). Other held records,
 * for example ERP rows, stay held as before.
 */
export function heldSignalNeedsInformation(signal: CaseSignal): boolean {
  return !isAnswer(signal) && (speaksOfDisruption(signal) || signal.sourceType === "supplier_email");
}

/**
 * Rules `info-gaps.v1` (docs/information-requests.md). Facts the platform needs but could not establish from
 * the signals and, when an investigation ran, from the records retrieved for this tenant. Deterministic; the
 * signal text is matched as data. `retrieved` is null for a held signal, which has no retrieval yet.
 */
export function informationGaps(signals: readonly CaseSignal[], retrieved: Retrieved | null): InformationGap[] {
  const reports = signals.filter((s) => !isAnswer(s));
  const latest = reports[0];
  if (!latest) return [];
  const refs = mergeReferences(signals);
  // A team answer newer than the newest report settles the questions only a person can answer.
  const answered = signals.some((s) => isAnswer(s) && s.receivedAt >= latest.receivedAt);
  const disruption = reports.some((s) => hasDisruptionLanguage(s.normalized));
  // An email the rules could not place: ask what happened first; the other questions follow once it is known.
  if (retrieved === null && !answered && latest.sourceType === "supplier_email" && !reports.some(speaksOfDisruption)) {
    return [gap("relevance_unclear")];
  }
  const out: InformationGap[] = [];

  const po = retrieved?.purchaseOrder ?? null;
  const poNotFound = po !== null && !po.found;
  const poMissing = !refs.purchaseOrder && !po;
  if (poNotFound) out.push(gap("purchase_order_not_found", po.key));
  else if (poMissing) out.push(gap("purchase_order_missing"));

  if (!answered && po?.record && refs.supplier && po.record.supplierId !== refs.supplier) {
    out.push({
      ...gap("supplier_unknown", po.key),
      question: `The sender matches Zoho vendor ${refs.supplier}, but ${po.record.id} belongs to ${po.record.supplierName}. Is this the correct purchase order?`,
      why: "The sender's vendor record and the purchase-order supplier do not match.",
    });
  } else if ((poNotFound || poMissing) && !refs.supplier && !answered) out.push(gap("supplier_unknown"));

  if (retrieved) {
    if (retrieved.material && !retrieved.material.found) out.push(gap("material_unknown", retrieved.material.key));
    else if (!retrieved.materialId && po?.found) out.push(gap("material_unknown"));
  }

  const hasQuantity = signals.some((s) => s.normalized.quantity !== null);
  if (disruption && !hasQuantity && !retrieved?.line) out.push(gap("quantity_missing"));

  if (hasHedgedLanguage(latest.normalized) && !answered) out.push(gap("delay_unconfirmed"));

  return out.slice(0, MAX_QUESTIONS);
}

/** Two gap lists ask the same questions (same keys about the same identifiers). */
export function sameGaps(a: readonly Pick<InformationGap, "key" | "subject">[], b: readonly Pick<InformationGap, "key" | "subject">[]): boolean {
  const sig = (list: readonly Pick<InformationGap, "key" | "subject">[]) =>
    list.map((g) => `${g.key}:${g.subject ?? ""}`).sort().join("|");
  return sig(a) === sig(b);
}
