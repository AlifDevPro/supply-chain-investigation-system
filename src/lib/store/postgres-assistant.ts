import { assistantResultSchema, type AssistantFailureCode } from "@/lib/assistant/types";
import type { SqlClient, SqlRow } from "@/lib/db/sql";
import type { AiQueryRow, AiSettingsRow, AssistantRepository } from "./assistant-types";
import { mapErrors } from "./postgres-governance";

const iso = (value: unknown): string => (value instanceof Date ? value : new Date(String(value))).toISOString();
const intOrNull = (value: unknown): number | null => (value == null ? null : Number(value));

function parseJson(raw: unknown): unknown {
  if (raw == null) return null;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

function rowToQuery(row: SqlRow): AiQueryRow {
  const result = parseJson(row.result);
  const tools = parseJson(row.tool_names);
  return {
    tenantId: String(row.tenant_id),
    id: String(row.id),
    userId: String(row.user_id),
    question: String(row.question),
    status: row.status === "answered" ? "answered" : "failed",
    failureCode: row.failure_code == null ? null : (String(row.failure_code) as AssistantFailureCode),
    // Stored answers are re-validated on read; a row that no longer matches the contract is shown as failed.
    result: result == null ? null : (assistantResultSchema.safeParse(result).data ?? null),
    toolNames: Array.isArray(tools) ? tools.filter((t): t is string => typeof t === "string") : [],
    provider: String(row.provider),
    model: String(row.model),
    inputTokens: intOrNull(row.input_tokens),
    outputTokens: intOrNull(row.output_tokens),
    durationMs: Number(row.duration_ms),
    createdAt: iso(row.created_at),
  };
}

export class PostgresAssistantRepository implements AssistantRepository {
  constructor(private readonly client: SqlClient) {}

  async getSettings(tenantId: string): Promise<AiSettingsRow | null> {
    const rows = await this.client.query("select * from organization_ai_settings where tenant_id = $1", [tenantId]);
    const row = rows[0];
    if (!row) return null;
    return { tenantId: String(row.tenant_id), enabled: row.enabled === true, updatedBy: String(row.updated_by), updatedAt: iso(row.updated_at) };
  }

  async saveSettings(row: AiSettingsRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into organization_ai_settings (tenant_id, enabled, updated_by, updated_at) values ($1, $2, $3, $4)
           on conflict (tenant_id) do update
             set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          [row.tenantId, row.enabled, row.updatedBy, row.updatedAt],
        ),
      "organization_ai_settings",
    );
  }

  async insertQuery(row: AiQueryRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into ai_queries (tenant_id, id, user_id, question, status, failure_code, result, tool_names, provider, model,
             input_tokens, output_tokens, duration_ms, created_at)
           values ($1, $2, $3, $4, $5, $6, $7::text::jsonb, $8::text::jsonb, $9, $10, $11, $12, $13, $14)`,
          [
            row.tenantId, row.id, row.userId, row.question, row.status, row.failureCode,
            row.result == null ? null : JSON.stringify(row.result), JSON.stringify(row.toolNames),
            row.provider, row.model, row.inputTokens, row.outputTokens, row.durationMs, row.createdAt,
          ],
        ),
      "ai_queries",
    );
  }

  async listQueries(tenantId: string, options: { userId?: string; limit: number }): Promise<AiQueryRow[]> {
    const limit = Math.max(1, Math.min(options.limit, 200));
    const rows = options.userId
      ? await this.client.query(
          "select * from ai_queries where tenant_id = $1 and user_id = $2 order by created_at desc, id desc limit $3",
          [tenantId, options.userId, limit],
        )
      : await this.client.query("select * from ai_queries where tenant_id = $1 order by created_at desc, id desc limit $2", [tenantId, limit]);
    return rows.map(rowToQuery);
  }

  async getQuery(tenantId: string, id: string): Promise<AiQueryRow | null> {
    const rows = await this.client.query("select * from ai_queries where tenant_id = $1 and id = $2", [tenantId, id]);
    return rows[0] ? rowToQuery(rows[0]) : null;
  }
}
