import type { FeedSource } from "@/components/activity/feed";
import { providerLabel } from "@/lib/ai/view";
import type { Unit } from "@/lib/domain/common";
import type { StoredExtraction } from "@/lib/store/extraction-types";
import type { InformationRequestRow, StoredQuestion } from "@/lib/store/information-types";

export type InformationQuestionView = StoredQuestion;

/** The message a question is about, as the team sees it: where it came from and a short excerpt. */
export interface InformationSourceView {
  source: FeedSource;
  /** e.g. "Supplier email". */
  kind: string | null;
  label: string;
  receivedAt: string;
  /** At most 600 characters, as stored at ingestion. Never the full message body. */
  excerpt: string | null;
}

/** What the review queue shows for one open information request. */
export interface InformationRequestView {
  id: string;
  caseId: string | null;
  signalId: string | null;
  /** Case title or held-signal label. */
  title: string;
  createdAt: string;
  phrasedBy: InformationRequestRow["phrasedBy"];
  questions: StoredQuestion[];
  message: InformationSourceView | null;
  /** Only a question about a held message (no case yet) can be marked not supply-related. */
  dismissable: boolean;
  suggestion: InformationSuggestion | null;
}

/**
 * Details the AI extraction read from the message, offered to the person answering. Only values the extraction
 * kept (each backed by a quote found in the message text) are included. Never applied without a person choosing to.
 */
export interface InformationSuggestion {
  /** Who read them, e.g. "OpenAI (gpt-4.1-mini)". */
  by: string;
  purchaseOrder: string | null;
  material: string | null;
  quantity: { value: number; unit: Unit | null } | null;
  delayDays: number | null;
  /** What each value rests on, in the message's own words. */
  quotes: Array<{ label: string; value: string; quote: string }>;
}

const SUGGESTION_LABEL: Partial<Record<StoredExtraction["fields"][number]["field"], string>> = {
  purchaseOrder: "Purchase order",
  material: "Material",
  quantity: "Quantity",
  unit: "Unit",
  delayDays: "Delay (days)",
};

export function toInformationSuggestion(x: StoredExtraction | null | undefined): InformationSuggestion | null {
  if (!x || x.status !== "completed") return null;
  const get = (f: string) => x.fields.find((v) => v.field === f)?.value;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const unit = str(get("unit"));
  const quantity = num(get("quantity"));
  const suggestion: InformationSuggestion = {
    by: providerLabel(x.provider, x.model),
    purchaseOrder: str(get("purchaseOrder")),
    material: str(get("material")),
    quantity: quantity === null ? null : { value: quantity, unit: unit === "m" || unit === "yd" || unit === "kg" || unit === "pcs" ? unit : null },
    delayDays: num(get("delayDays")),
    quotes: x.fields.flatMap((f) => {
      const label = SUGGESTION_LABEL[f.field];
      return label ? [{ label, value: String(f.value), quote: f.quote }] : [];
    }),
  };
  return suggestion.quotes.length ? suggestion : null;
}

export function toInformationRequestView(
  row: InformationRequestRow,
  title: string | null,
  message: InformationSourceView | null = null,
  suggestion: InformationSuggestion | null = null,
): InformationRequestView {
  return {
    id: row.id,
    caseId: row.caseId,
    signalId: row.signalId,
    title: title ?? (row.caseId ? `Case ${row.caseId}` : `Signal ${row.signalId}`),
    createdAt: row.createdAt,
    phrasedBy: row.phrasedBy,
    questions: row.questions,
    message,
    dismissable: row.caseId === null && row.signalId !== null,
    suggestion,
  };
}

/** What the header bell and the sidebar show. Safe for the browser: titles, counts and links, no excerpts. */
export interface NotificationSummary {
  openQuestions: number;
  items: Array<{ id: string; title: string; createdAt: string; questions: number; href: string; source: string | null }>;
}
