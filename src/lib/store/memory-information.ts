import type {
  InformationAnswer,
  InformationClosedReason,
  InformationRequestRepository,
  InformationRequestRow,
  InformationRequestStatus,
  InformationTarget,
} from "./information-types";
import type { MemoryDb } from "./memory";
import { ForeignKeyViolationError, UniqueViolationError } from "./types";

const clone = <T>(v: T): T => structuredClone(v);

const matches = (r: InformationRequestRow, target: InformationTarget) =>
  "caseId" in target ? r.caseId === target.caseId : r.caseId === null && r.signalId === target.signalId;

export class InMemoryInformationRequestRepository implements InformationRequestRepository {
  constructor(readonly db: MemoryDb) {}

  private rows(tenantId: string) {
    return this.db.informationRequests.filter((r) => r.tenantId === tenantId);
  }

  private find(tenantId: string, id: string) {
    return this.db.informationRequests.find((r) => r.tenantId === tenantId && r.id === id);
  }

  async insert(row: InformationRequestRow): Promise<void> {
    if ((row.caseId === null) === (row.signalId === null)) throw new Error("exactly one target is required");
    if (row.caseId && !this.db.cases.some((c) => c.tenantId === row.tenantId && c.id === row.caseId)) {
      throw new ForeignKeyViolationError("information_requests_case_fk");
    }
    if (row.signalId && !this.db.signals.some((s) => s.tenantId === row.tenantId && s.id === row.signalId)) {
      throw new ForeignKeyViolationError("information_requests_signal_fk");
    }
    if (this.find(row.tenantId, row.id)) throw new UniqueViolationError("information_requests");
    const target: InformationTarget = row.caseId ? { caseId: row.caseId } : { signalId: row.signalId! };
    if (row.status === "open" && this.rows(row.tenantId).some((r) => r.status === "open" && matches(r, target))) {
      throw new UniqueViolationError("information_requests_open");
    }
    this.db.informationRequests.push(clone(row));
  }

  async get(tenantId: string, id: string): Promise<InformationRequestRow | null> {
    return clone(this.find(tenantId, id) ?? null);
  }

  async findOpen(tenantId: string, target: InformationTarget): Promise<InformationRequestRow | null> {
    return clone(this.rows(tenantId).find((r) => r.status === "open" && matches(r, target)) ?? null);
  }

  async list(tenantId: string, options: { status?: InformationRequestStatus; limit: number }): Promise<InformationRequestRow[]> {
    const limit = Math.max(1, Math.min(options.limit, 200));
    return this.rows(tenantId)
      .filter((r) => !options.status || r.status === options.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map(clone);
  }

  async countOpen(tenantId: string): Promise<number> {
    return this.rows(tenantId).filter((r) => r.status === "open").length;
  }

  async markAnswered(
    tenantId: string,
    id: string,
    a: { answer: InformationAnswer; answeredBy: string; answeredByName: string; at: string },
  ): Promise<boolean> {
    const row = this.find(tenantId, id);
    if (!row || row.status !== "open") return false;
    if (!this.db.users.some((u) => u.tenantId === tenantId && u.id === a.answeredBy)) throw new ForeignKeyViolationError("information_requests_user_fk");
    Object.assign(row, { status: "answered", answer: clone(a.answer), answeredBy: a.answeredBy, answeredByName: a.answeredByName, answeredAt: a.at, updatedAt: a.at });
    return true;
  }

  async recordResult(tenantId: string, id: string, result: { answerSignalId: string | null; resultCaseId: string | null; at: string }): Promise<void> {
    const row = this.find(tenantId, id);
    if (!row || row.status !== "answered") throw new Error("request is not answered");
    Object.assign(row, { answerSignalId: result.answerSignalId, resultCaseId: result.resultCaseId, updatedAt: result.at });
  }

  async close(tenantId: string, id: string, reason: InformationClosedReason, at: string): Promise<boolean> {
    const row = this.find(tenantId, id);
    if (!row || row.status !== "open") return false;
    Object.assign(row, { status: "closed", closedReason: reason, updatedAt: at });
    return true;
  }
}
