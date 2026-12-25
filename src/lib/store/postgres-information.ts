import { z } from "zod";
import type { SqlClient, SqlRow } from "@/lib/db/sql";
import {
  informationAnswerSchema,
  storedQuestionSchema,
  type InformationAnswer,
  type InformationClosedReason,
  type InformationRequestRepository,
  type InformationRequestRow,
  type InformationRequestStatus,
  type InformationTarget,
} from "./information-types";
import { mapErrors } from "./postgres-governance";

const iso = (value: unknown): string => (value instanceof Date ? value : new Date(String(value))).toISOString();
const isoOrNull = (value: unknown): string | null => (value == null ? null : iso(value));
const strOrNull = (value: unknown): string | null => (value == null ? null : String(value));
const parseJson = (raw: unknown): unknown => (raw == null ? null : typeof raw === "string" ? JSON.parse(raw) : raw);

const statusSchema = z.enum(["open", "answered", "closed"]);
const phrasedBySchema = z.enum(["rules", "ollama", "openai"]);
const closedSchema = z.enum(["no_longer_needed", "superseded", "dismissed"]);

function rowToRequest(row: SqlRow): InformationRequestRow {
  // Stored JSON is re-validated on read; it is never trusted to still match the contract.
  const questions = z.array(storedQuestionSchema).parse(parseJson(row.questions));
  const answer = parseJson(row.answer);
  return {
    tenantId: String(row.tenant_id),
    id: String(row.id),
    caseId: strOrNull(row.case_id),
    signalId: strOrNull(row.signal_id),
    status: statusSchema.parse(row.status),
    questions,
    ruleVersion: String(row.rule_version),
    phrasedBy: phrasedBySchema.parse(row.phrased_by),
    model: strOrNull(row.model),
    answer: answer == null ? null : informationAnswerSchema.parse(answer),
    answeredBy: strOrNull(row.answered_by),
    answeredByName: strOrNull(row.answered_by_name),
    answeredAt: isoOrNull(row.answered_at),
    answerSignalId: strOrNull(row.answer_signal_id),
    resultCaseId: strOrNull(row.result_case_id),
    closedReason: row.closed_reason == null ? null : closedSchema.parse(row.closed_reason),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export class PostgresInformationRequestRepository implements InformationRequestRepository {
  constructor(private readonly client: SqlClient) {}

  async insert(row: InformationRequestRow): Promise<void> {
    await mapErrors(
      () =>
        this.client.query(
          `insert into information_requests (tenant_id, id, case_id, signal_id, status, questions, rule_version, phrased_by, model,
             created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6::text::jsonb, $7, $8, $9, $10, $11)`,
          [
            row.tenantId, row.id, row.caseId, row.signalId, row.status, JSON.stringify(row.questions), row.ruleVersion,
            row.phrasedBy, row.model, row.createdAt, row.updatedAt,
          ],
        ),
      "information_requests",
    );
  }

  async get(tenantId: string, id: string): Promise<InformationRequestRow | null> {
    const rows = await this.client.query("select * from information_requests where tenant_id = $1 and id = $2", [tenantId, id]);
    return rows[0] ? rowToRequest(rows[0]) : null;
  }

  async findOpen(tenantId: string, target: InformationTarget): Promise<InformationRequestRow | null> {
    const rows =
      "caseId" in target
        ? await this.client.query("select * from information_requests where tenant_id = $1 and status = 'open' and case_id = $2", [tenantId, target.caseId])
        : await this.client.query(
            "select * from information_requests where tenant_id = $1 and status = 'open' and case_id is null and signal_id = $2",
            [tenantId, target.signalId],
          );
    return rows[0] ? rowToRequest(rows[0]) : null;
  }

  async list(tenantId: string, options: { status?: InformationRequestStatus; limit: number }): Promise<InformationRequestRow[]> {
    const limit = Math.max(1, Math.min(options.limit, 200));
    const rows = options.status
      ? await this.client.query(
          "select * from information_requests where tenant_id = $1 and status = $2 order by created_at desc, id desc limit $3",
          [tenantId, options.status, limit],
        )
      : await this.client.query("select * from information_requests where tenant_id = $1 order by created_at desc, id desc limit $2", [tenantId, limit]);
    return rows.map(rowToRequest);
  }

  async countOpen(tenantId: string): Promise<number> {
    const rows = await this.client.query("select count(*)::int as n from information_requests where tenant_id = $1 and status = 'open'", [tenantId]);
    return Number(rows[0]?.n ?? 0);
  }

  async markAnswered(
    tenantId: string,
    id: string,
    a: { answer: InformationAnswer; answeredBy: string; answeredByName: string; at: string },
  ): Promise<boolean> {
    const rows = await mapErrors(
      () =>
        this.client.query(
          `update information_requests
              set status = 'answered', answer = $3::text::jsonb, answered_by = $4, answered_by_name = $5, answered_at = $6, updated_at = $6
            where tenant_id = $1 and id = $2 and status = 'open'
            returning id`,
          [tenantId, id, JSON.stringify(a.answer), a.answeredBy, a.answeredByName, a.at],
        ),
      "information_requests",
    );
    return rows.length === 1;
  }

  async recordResult(tenantId: string, id: string, result: { answerSignalId: string | null; resultCaseId: string | null; at: string }): Promise<void> {
    const rows = await mapErrors(
      () =>
        this.client.query(
          `update information_requests set answer_signal_id = $3, result_case_id = $4, updated_at = $5
            where tenant_id = $1 and id = $2 and status = 'answered' returning id`,
          [tenantId, id, result.answerSignalId, result.resultCaseId, result.at],
        ),
      "information_requests",
    );
    if (rows.length !== 1) throw new Error("request is not answered");
  }

  async close(tenantId: string, id: string, reason: InformationClosedReason, at: string): Promise<boolean> {
    const rows = await this.client.query(
      `update information_requests set status = 'closed', closed_reason = $3, updated_at = $4
        where tenant_id = $1 and id = $2 and status = 'open' returning id`,
      [tenantId, id, reason, at],
    );
    return rows.length === 1;
  }
}
