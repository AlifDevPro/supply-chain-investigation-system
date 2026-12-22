import type { DataMode } from "@/lib/domain/common";
import type { ErrorClass } from "@/lib/domain/events";

export type ToolCallStatus = "completed" | "failed" | "unauthorized";
export type ToolActorKind = "mcp_key" | "session" | "stdio";
/** `gmail` and `zoho_inventory` are OAuth connections. The others remain only on historical runs. */
export type ConnectorId = "mailbox" | "erp_po" | "carrier" | "gmail" | "zoho_inventory";
export type ConnectorRunStatus = "completed" | "failed" | "skipped";
export type HttpStatusClass = "2xx" | "4xx" | "5xx" | "network";

export interface ToolCallRow {
  tenantId: string;
  id: string;
  toolName: string;
  status: ToolCallStatus;
  durationMs: number | null;
  actorKind: ToolActorKind;
  actorId: string;
  errorClass: ErrorClass | null;
  metadata: Record<string, string | number | boolean>;
  at: string;
  dataMode: DataMode;
}

export interface ConnectorRunRow {
  tenantId: string;
  id: string;
  connectorId: ConnectorId;
  /** The OAuth connection that ran, when the run belongs to one. */
  connectionId: string | null;
  status: ConnectorRunStatus;
  httpStatusClass: HttpStatusClass | null;
  signalsIngested: number;
  errorClass: ErrorClass | null;
  durationMs: number | null;
  actorUserId: string | null;
  metadata: Record<string, string | number | boolean>;
  at: string;
  dataMode: DataMode;
}

export interface IntegrationRepository {
  insertToolCall(row: ToolCallRow): Promise<void>;
  listToolCalls(tenantId: string, options: { limit: number }): Promise<ToolCallRow[]>;
  insertConnectorRun(row: ConnectorRunRow): Promise<void>;
  listConnectorRuns(
    tenantId: string,
    options: { limit: number; connectorId?: ConnectorId; connectionId?: string },
  ): Promise<ConnectorRunRow[]>;
  latestConnectorRun(tenantId: string, connectorId: ConnectorId): Promise<ConnectorRunRow | null>;
}
