import type { AssistantFailureCode, AssistantResult } from "@/lib/assistant/types";

/** Per-organization AI opt-in. Absent row means off. */
export interface AiSettingsRow {
  tenantId: string;
  enabled: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface AiQueryRow {
  tenantId: string;
  id: string;
  userId: string;
  question: string;
  status: "answered" | "failed";
  failureCode: AssistantFailureCode | null;
  /** Validated result; null when the question failed. */
  result: AssistantResult | null;
  toolNames: string[];
  provider: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
  createdAt: string;
}

export interface AssistantRepository {
  getSettings(tenantId: string): Promise<AiSettingsRow | null>;
  saveSettings(row: AiSettingsRow): Promise<void>;
  insertQuery(row: AiQueryRow): Promise<void>;
  /** Newest first. With `userId`, only that member's questions. */
  listQueries(tenantId: string, options: { userId?: string; limit: number }): Promise<AiQueryRow[]>;
  getQuery(tenantId: string, id: string): Promise<AiQueryRow | null>;
}
