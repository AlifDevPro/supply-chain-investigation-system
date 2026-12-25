import { z } from "zod";

/**
 * Assistant result contracts. Datasets are produced by server tools from tenant records; the model only chooses
 * which dataset to chart and which records to cite. Every figure the UI shows comes from a dataset, not model text.
 */
export const MAX_QUESTION_CHARS = 500;
export const MAX_DATASET_ROWS = 25;

export const cellSchema = z.union([z.string().max(300), z.number().finite(), z.null()]);
export type Cell = z.infer<typeof cellSchema>;

export const columnSchema = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  kind: z.enum(["text", "number", "date", "status"]),
});
export type DatasetColumn = z.infer<typeof columnSchema>;

export const sourceKindSchema = z.enum(["case", "signal", "purchase_order", "shipment", "material", "inventory", "production_order", "aggregate"]);
export type SourceKind = z.infer<typeof sourceKindSchema>;

export const sourceRefSchema = z.object({
  kind: sourceKindSchema,
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(120),
  /** In-app link, always a relative path built by the server. */
  href: z.string().regex(/^\/[A-Za-z0-9/_?=&.%-]*$/).nullable(),
});
export type SourceRef = z.infer<typeof sourceRefSchema>;

export const datasetSchema = z.object({
  id: z.string().regex(/^d\d{1,2}$/),
  tool: z.string().min(1).max(64),
  title: z.string().min(1).max(120),
  columns: z.array(columnSchema).min(1).max(10),
  rows: z.array(z.record(z.string(), cellSchema)).max(MAX_DATASET_ROWS),
  truncated: z.boolean(),
  sources: z.array(sourceRefSchema).max(MAX_DATASET_ROWS + 1),
});
export type Dataset = z.infer<typeof datasetSchema>;

export const chartSpecSchema = z.object({
  type: z.enum(["bar", "line"]),
  datasetId: z.string(),
  x: z.string(),
  y: z.string(),
});
export type ChartSpec = z.infer<typeof chartSpecSchema>;

export const assistantResultSchema = z.object({
  answer: z.string().min(1).max(1200),
  citations: z.array(sourceRefSchema).max(12),
  chart: chartSpecSchema.nullable(),
  /** Dataset shown as the table; usually the charted one. */
  tableId: z.string().nullable(),
  datasets: z.array(datasetSchema).max(8),
  followUps: z.array(z.string().min(1).max(120)).max(3),
  /** Notes the server added, e.g. "Chart omitted: column is not numeric". */
  notes: z.array(z.string().max(160)).max(5),
});
export type AssistantResult = z.infer<typeof assistantResultSchema>;

export type AssistantFailureCode =
  | "not_configured"
  | "disabled"
  | "rate_limited"
  | "invalid_question"
  | "timeout"
  | "unavailable"
  | "invalid_output"
  | "tool_budget"
  | "store_error";

/** What the Ask AI page renders for one question. */
export interface AssistantQueryView {
  id: string;
  question: string;
  status: "answered" | "failed";
  failure: AssistantFailureCode | null;
  result: AssistantResult | null;
  toolNames: string[];
  model: string;
  durationMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
}

export const FAILURE_MESSAGE: Record<AssistantFailureCode, string> = {
  not_configured: "AI isn't configured on this server.",
  disabled: "AI is off for your organization.",
  rate_limited: "Too many questions. Try again in a minute.",
  invalid_question: "Ask a question between 3 and 500 characters.",
  timeout: "The model took too long. Try a narrower question.",
  unavailable: "The AI provider is unavailable right now.",
  invalid_output: "The model's answer failed validation and was discarded.",
  tool_budget: "The question needed too many lookups. Try a narrower question.",
  store_error: "Your organization's data could not be read.",
};

/** Display names for assistant tools; safe to import in client components. */
export const TOOL_LABEL = {
  overview_metrics: "Overview metrics",
  investigations_by_state: "Cases by state",
  investigations_by_severity: "Cases by severity",
  list_investigations: "Investigations",
  review_queue: "Review queue",
  recent_signals: "Recent signals",
  signals_by_triage: "Signals by triage",
  get_purchase_order: "Purchase order",
  get_shipments_for_po: "Shipments for PO",
  get_shipment: "Shipment",
  get_inventory_balance: "Inventory",
  search_quality_by_lot: "Lot quality",
  get_inventory_reservations: "Reservations",
  get_production_requirements: "Requirements",
} as const;

export function toolLabel(name: string): string {
  return (TOOL_LABEL as Record<string, string>)[name] ?? name;
}

/** Server-side AI status. Never includes the key, only whether it is set and which model it names. */
export interface AiStatus {
  configured: boolean;
  /** AI_PROVIDER as configured on the server: `none` or `mock` mean Ask AI has no model. */
  provider: "none" | "mock" | "ollama" | "openai";
  /** True when the configured model is remote (OpenAI): questions and looked-up rows leave the server. */
  remote: boolean;
  model: string | null;
  enabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}
