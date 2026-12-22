import type { AiQueryRow, AiSettingsRow, AssistantRepository } from "./assistant-types";
import type { MemoryDb } from "./memory";
import { ForeignKeyViolationError, UniqueViolationError } from "./types";

const clone = <T>(v: T): T => structuredClone(v);

export class InMemoryAssistantRepository implements AssistantRepository {
  constructor(readonly db: MemoryDb) {}

  private requireUser(tenantId: string, userId: string, label: string) {
    if (!this.db.users.some((u) => u.tenantId === tenantId && u.id === userId)) throw new ForeignKeyViolationError(label);
  }

  async getSettings(tenantId: string): Promise<AiSettingsRow | null> {
    return clone(this.db.aiSettings.get(tenantId) ?? null);
  }

  async saveSettings(row: AiSettingsRow): Promise<void> {
    this.requireUser(row.tenantId, row.updatedBy, "organization_ai_settings");
    this.db.aiSettings.set(row.tenantId, clone(row));
  }

  async insertQuery(row: AiQueryRow): Promise<void> {
    this.requireUser(row.tenantId, row.userId, "ai_queries");
    if (this.db.aiQueries.some((q) => q.tenantId === row.tenantId && q.id === row.id)) throw new UniqueViolationError("ai_queries");
    this.db.aiQueries.push(clone(row));
  }

  async listQueries(tenantId: string, options: { userId?: string; limit: number }): Promise<AiQueryRow[]> {
    const limit = Math.max(1, Math.min(options.limit, 200));
    return this.db.aiQueries
      .filter((q) => q.tenantId === tenantId && (!options.userId || q.userId === options.userId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .slice(0, limit)
      .map(clone);
  }

  async getQuery(tenantId: string, id: string): Promise<AiQueryRow | null> {
    return clone(this.db.aiQueries.find((q) => q.tenantId === tenantId && q.id === id) ?? null);
  }
}
