import { z } from "zod";
import { listItemToCase } from "@/lib/data/cases";
import { computeOverviewMetrics, stageDistribution } from "@/lib/derive";
import { buildReviewQueue } from "@/lib/derive/review-queue";
import { caseStateSchema, severitySchema, triageOutcomeSchema, type InvestigationCase } from "@/lib/domain";
import type { BusinessRecordReader } from "@/lib/investigation/reader";
import type { InventoryBalanceRecord, PurchaseOrderRecord, RequirementRecord, ReservationRecord, ShipmentRecord } from "@/lib/investigation/records";
import { invokeTool, type McpHostDeps } from "@/lib/mcp/host";
import { toolInputSchemas } from "@/lib/mcp/tools";
import type { GovernanceRepository } from "@/lib/store/governance-types";
import type { InvestigationRepository } from "@/lib/store/investigation-types";
import type { SignalRepository } from "@/lib/store/types";
import { MAX_DATASET_ROWS, TOOL_LABEL, type Cell, type Dataset, type DatasetColumn, type SourceRef } from "./types";

/**
 * Read-only tools the assistant may call. Each one reads the session's organization only (the tenant comes from
 * `deps`, never from model arguments), validates its arguments with zod and returns at most MAX_DATASET_ROWS rows.
 * There is no query language and no write path.
 */
export interface AssistantToolDeps {
  tenantId: string;
  reader: BusinessRecordReader;
  investigations: Pick<InvestigationRepository, "listCases">;
  signals: Pick<SignalRepository, "listSignals">;
  governance: Pick<GovernanceRepository, "closedSignalIds">;
  now: Date;
  mcp: McpHostDeps;
  actorId: string;
}

async function mcpResult<T>(deps: AssistantToolDeps, name: string, args: Record<string, unknown>): Promise<T> {
  const result = await invokeTool(deps.mcp, name, args, { kind: "session", id: deps.actorId });
  return result.result as T;
}

export type DatasetDraft = Omit<Dataset, "id">;

interface ToolDef<A> {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  args: z.ZodType<A>;
  run(args: A, deps: AssistantToolDeps): Promise<DatasetDraft>;
}

const TEXT_CAP = 160;
const text = (v: string | null | undefined): string | null => (v == null ? null : v.length > TEXT_CAP ? `${v.slice(0, TEXT_CAP - 1)}…` : v);
const enc = encodeURIComponent;

const noArgs = { type: "object", properties: {}, required: [], additionalProperties: false } as const;
const stringArgs = (...names: string[]) => ({
  type: "object",
  properties: Object.fromEntries(names.map((n) => [n, { type: "string" }])),
  required: names,
  additionalProperties: false,
});

function capRows<T>(rows: readonly T[]): { rows: T[]; truncated: boolean } {
  return { rows: rows.slice(0, MAX_DATASET_ROWS), truncated: rows.length > MAX_DATASET_ROWS };
}

const caseRef = (c: { id: string; title: string }): SourceRef => ({
  kind: "case",
  id: c.id,
  label: text(c.title) ?? c.id,
  href: `/investigations/${enc(c.id)}`,
});
const poRef = (id: string): SourceRef => ({ kind: "purchase_order", id, label: id, href: `/graph?focus=purchase_order&id=${enc(id)}` });
const materialRef = (id: string): SourceRef => ({ kind: "material", id, label: id, href: `/graph?focus=material&id=${enc(id)}` });
const shipmentRef = (id: string): SourceRef => ({ kind: "shipment", id, label: id, href: `/evidence?q=${enc(id)}` });
const aggregateRef = (title: string): SourceRef => ({ kind: "aggregate", id: "", label: title, href: null });

async function loadCases(deps: AssistantToolDeps): Promise<InvestigationCase[]> {
  return (await deps.investigations.listCases(deps.tenantId, { limit: 200 })).map(listItemToCase);
}

function countBy(title: string, keyLabel: string, counts: Array<{ key: string; count: number }>, href: string | null): DatasetDraft {
  return {
    tool: "",
    title,
    columns: [
      { key: "key", label: keyLabel, kind: "status" },
      { key: "count", label: "Count", kind: "number" },
    ],
    rows: counts.map((c) => ({ key: c.key, count: c.count })),
    truncated: false,
    sources: [{ ...aggregateRef(title), href }],
  };
}

const CASE_COLUMNS: DatasetColumn[] = [
  { key: "id", label: "Case", kind: "text" },
  { key: "title", label: "Title", kind: "text" },
  { key: "state", label: "State", kind: "status" },
  { key: "severity", label: "Severity", kind: "status" },
  { key: "impact", label: "Impact", kind: "text" },
  { key: "impactStatus", label: "Impact status", kind: "status" },
  { key: "affectedOrders", label: "Orders", kind: "number" },
  { key: "updatedAt", label: "Updated", kind: "date" },
];

const TOOLS = [
  {
    name: "overview_metrics",
    description: "Headline counts for the organization: active investigations, awaiting review, orders at risk, shortages.",
    parameters: noArgs,
    args: z.object({}).strict(),
    async run(_args, deps) {
      const m = computeOverviewMetrics(await loadCases(deps));
      const rows: Array<Record<string, Cell>> = [
        { metric: "Active investigations", value: m.activeInvestigations },
        { metric: "Awaiting review", value: m.awaitingReview },
        { metric: "Orders at risk", value: m.ordersAtRisk.total },
        { metric: "Orders at risk (verified)", value: m.ordersAtRisk.verified },
        { metric: "Orders at risk (provisional)", value: m.ordersAtRisk.provisional },
        { metric: "Shortages under investigation", value: m.shortages.total },
        { metric: "Shortages (verified)", value: m.shortages.verified },
      ];
      return {
        tool: "",
        title: "Overview metrics",
        columns: [
          { key: "metric", label: "Metric", kind: "text" },
          { key: "value", label: "Value", kind: "number" },
        ],
        rows,
        truncated: false,
        sources: [{ ...aggregateRef("Overview metrics"), href: "/overview" }],
      };
    },
  } satisfies ToolDef<Record<string, never>>,
  {
    name: "investigations_by_state",
    description: "Number of investigations in each lifecycle state.",
    parameters: noArgs,
    args: z.object({}).strict(),
    async run(_args, deps) {
      const dist = stageDistribution(await loadCases(deps), caseStateSchema.options);
      return countBy("Investigations by state", "State", dist.map((d) => ({ key: d.state, count: d.count })), "/investigations");
    },
  } satisfies ToolDef<Record<string, never>>,
  {
    name: "investigations_by_severity",
    description: "Number of investigations at each severity.",
    parameters: noArgs,
    args: z.object({}).strict(),
    async run(_args, deps) {
      const cases = await loadCases(deps);
      const counts = severitySchema.options
        .map((s) => ({ key: s, count: cases.filter((c) => c.severity === s).length }))
        .filter((c) => c.count > 0);
      return countBy("Investigations by severity", "Severity", counts, "/investigations");
    },
  } satisfies ToolDef<Record<string, never>>,
  {
    name: "list_investigations",
    description: "Investigations, newest first, optionally filtered by state and severity. Use \"any\" for no filter.",
    parameters: {
      type: "object",
      properties: {
        state: { type: "string", enum: [...caseStateSchema.options, "any"] },
        severity: { type: "string", enum: [...severitySchema.options, "any"] },
      },
      required: ["state", "severity"],
      additionalProperties: false,
    },
    args: z.object({ state: z.enum([...caseStateSchema.options, "any"]), severity: z.enum([...severitySchema.options, "any"]) }).strict(),
    async run(args, deps) {
      const filtered = (await loadCases(deps)).filter(
        (c) => (args.state === "any" || c.state === args.state) && (args.severity === "any" || c.severity === args.severity),
      );
      const { rows, truncated } = capRows(filtered);
      return {
        tool: "",
        title: "Investigations",
        columns: CASE_COLUMNS,
        rows: rows.map((c) => ({
          id: c.id,
          title: text(c.title),
          state: c.state,
          severity: c.severity,
          impact: text(c.impactLabel),
          impactStatus: c.impactStatus,
          affectedOrders: c.affectedOrders,
          updatedAt: c.updatedAt,
        })),
        truncated,
        sources: rows.map(caseRef),
      };
    },
  } satisfies ToolDef<{ state: string; severity: string }>,
  {
    name: "review_queue",
    description: "Items waiting for a person: cases needing review or approval and signals held for review.",
    parameters: noArgs,
    args: z.object({}).strict(),
    async run(_args, deps) {
      const [signals, cases, closed] = await Promise.all([
        deps.signals.listSignals(deps.tenantId, { limit: 500 }),
        loadCases(deps),
        deps.governance.closedSignalIds(deps.tenantId),
      ]);
      const items = buildReviewQueue(signals, cases, deps.now.toISOString(), new Set(closed));
      const { rows, truncated } = capRows(items);
      return {
        tool: "",
        title: "Review queue",
        columns: [
          { key: "id", label: "Item", kind: "text" },
          { key: "title", label: "Title", kind: "text" },
          { key: "kind", label: "Kind", kind: "status" },
          { key: "severity", label: "Severity", kind: "status" },
          { key: "ageHours", label: "Age (h)", kind: "number" },
          { key: "nextStep", label: "Next step", kind: "text" },
        ],
        rows: rows.map((i) => ({
          id: i.caseId ?? i.signalId ?? i.id,
          title: text(i.title),
          kind: i.kind,
          severity: i.severity,
          ageHours: i.ageHours,
          nextStep: text(i.nextStep),
        })),
        truncated,
        sources: rows.map((i) =>
          i.caseId
            ? caseRef({ id: i.caseId, title: i.title })
            : { kind: "signal" as const, id: i.signalId ?? i.id, label: text(i.title) ?? i.id, href: "/review" },
        ),
      };
    },
  } satisfies ToolDef<Record<string, never>>,
  {
    name: "recent_signals",
    description: "Most recent incoming signals with their triage outcome. Labels may contain supplier-written text.",
    parameters: noArgs,
    args: z.object({}).strict(),
    async run(_args, deps) {
      const signals = await deps.signals.listSignals(deps.tenantId, { limit: MAX_DATASET_ROWS });
      return {
        tool: "",
        title: "Recent signals",
        columns: [
          { key: "id", label: "Signal", kind: "text" },
          { key: "label", label: "Label", kind: "text" },
          { key: "source", label: "Source", kind: "status" },
          { key: "triage", label: "Triage", kind: "status" },
          { key: "caseId", label: "Case", kind: "text" },
          { key: "receivedAt", label: "Received", kind: "date" },
        ],
        rows: signals.map((s) => ({
          id: s.id,
          label: text(s.label),
          source: s.sourceType,
          triage: s.triageOutcome,
          caseId: s.caseId,
          receivedAt: s.receivedAt,
        })),
        truncated: false,
        sources: signals.map((s) => ({
          kind: "signal" as const,
          id: s.id,
          label: text(s.label) ?? s.id,
          href: s.caseId ? `/investigations/${enc(s.caseId)}` : "/live-activity",
        })),
      };
    },
  } satisfies ToolDef<Record<string, never>>,
  {
    name: "signals_by_triage",
    description: "Count of the last 500 signals by triage outcome.",
    parameters: noArgs,
    args: z.object({}).strict(),
    async run(_args, deps) {
      const signals = await deps.signals.listSignals(deps.tenantId, { limit: 500 });
      const counts = triageOutcomeSchema.options
        .map((o) => ({ key: o, count: signals.filter((s) => s.triageOutcome === o).length }))
        .filter((c) => c.count > 0);
      return countBy("Signals by triage outcome", "Triage", counts, "/live-activity");
    },
  } satisfies ToolDef<Record<string, never>>,
  {
    name: "get_purchase_order",
    description: "One purchase order and its lines.",
    parameters: stringArgs("purchaseOrderId"),
    args: toolInputSchemas.get_purchase_order.strict(),
    async run(args, deps) {
      const po = await mcpResult<PurchaseOrderRecord | null>(deps, "get_purchase_order", args);
      const { rows, truncated } = capRows(po?.lines ?? []);
      return {
        tool: "",
        title: po ? `${po.id} · ${text(po.supplierName)} · ${po.status}` : `Purchase order ${args.purchaseOrderId} not found`,
        columns: [
          { key: "line", label: "Line", kind: "number" },
          { key: "materialId", label: "Material", kind: "text" },
          { key: "quantity", label: "Quantity", kind: "number" },
          { key: "unit", label: "Unit", kind: "text" },
          { key: "promisedDate", label: "Promised", kind: "date" },
          { key: "destination", label: "Destination", kind: "text" },
        ],
        rows: rows.map((l) => ({
          line: l.lineNo,
          materialId: l.materialId,
          quantity: l.quantity,
          unit: l.unit ?? l.reportedUnit ?? "Unit unknown",
          promisedDate: l.promisedDate,
          destination: l.destinationLocationId,
        })),
        truncated,
        sources: po ? [poRef(po.id), ...[...new Set(rows.map((l) => l.materialId))].map(materialRef)] : [],
      };
    },
  } satisfies ToolDef<{ purchaseOrderId: string }>,
  {
    name: "get_shipments_for_po",
    description: "Shipments linked to a purchase order.",
    parameters: stringArgs("purchaseOrderId"),
    args: toolInputSchemas.get_shipments_for_po.strict(),
    async run(args, deps) {
      return shipmentsDataset(`Shipments for ${args.purchaseOrderId}`, await mcpResult<ShipmentRecord[]>(deps, "get_shipments_for_po", args));
    },
  } satisfies ToolDef<{ purchaseOrderId: string }>,
  {
    name: "get_shipment",
    description: "One shipment by id.",
    parameters: stringArgs("shipmentId"),
    args: toolInputSchemas.get_shipment.strict(),
    async run(args, deps) {
      const s = await mcpResult<ShipmentRecord | null>(deps, "get_shipment", args);
      return shipmentsDataset(s ? `Shipment ${s.id}` : `Shipment ${args.shipmentId} not found`, s ? [s] : []);
    },
  } satisfies ToolDef<{ shipmentId: string }>,
  {
    name: "get_inventory_balance",
    description: "Inventory balances for a material across locations, with lot and quality status.",
    parameters: stringArgs("materialId"),
    args: toolInputSchemas.get_inventory_balance.strict(),
    async run(args, deps) {
      return balancesDataset(`Inventory for ${args.materialId}`, await mcpResult<InventoryBalanceRecord[]>(deps, "get_inventory_balance", args), args.materialId);
    },
  } satisfies ToolDef<{ materialId: string }>,
  {
    name: "search_quality_by_lot",
    description: "Inventory balances recorded for a lot, including quality holds.",
    parameters: stringArgs("lot"),
    args: toolInputSchemas.search_quality_by_lot.strict(),
    async run(args, deps) {
      return balancesDataset(`Lot ${args.lot}`, await mcpResult<InventoryBalanceRecord[]>(deps, "search_quality_by_lot", args), null);
    },
  } satisfies ToolDef<{ lot: string }>,
  {
    name: "get_inventory_reservations",
    description: "Reservations of a material at one location.",
    parameters: stringArgs("materialId", "locationId"),
    args: toolInputSchemas.get_inventory_reservations.strict(),
    async run(args, deps) {
      const { rows, truncated } = capRows(await mcpResult<ReservationRecord[]>(deps, "get_inventory_reservations", args));
      return {
        tool: "",
        title: `Reservations of ${args.materialId} at ${args.locationId}`,
        columns: [
          { key: "id", label: "Reservation", kind: "text" },
          { key: "productionOrderId", label: "Production order", kind: "text" },
          { key: "quantity", label: "Quantity", kind: "number" },
          { key: "unit", label: "Unit", kind: "text" },
        ],
        rows: rows.map((r) => ({ id: r.id, productionOrderId: r.productionOrderId, quantity: r.quantity, unit: r.unit })),
        truncated,
        sources: [materialRef(args.materialId), ...rows.map((r) => ({ kind: "inventory" as const, id: r.id, label: r.id, href: null }))],
      };
    },
  } satisfies ToolDef<{ materialId: string; locationId: string }>,
  {
    name: "get_production_requirements",
    description: "Open production requirements for a material with required-by dates between from and to (YYYY-MM-DD).",
    parameters: stringArgs("materialId", "from", "to"),
    args: toolInputSchemas.get_production_requirements.strict(),
    async run(args, deps) {
      const { rows, truncated } = capRows(await mcpResult<RequirementRecord[]>(deps, "get_production_requirements", args));
      return {
        tool: "",
        title: `Requirements for ${args.materialId}, ${args.from} to ${args.to}`,
        columns: [
          { key: "productionOrderId", label: "Production order", kind: "text" },
          { key: "requiredBy", label: "Required by", kind: "date" },
          { key: "quantity", label: "Quantity", kind: "number" },
          { key: "unit", label: "Unit", kind: "text" },
          { key: "status", label: "Status", kind: "status" },
          { key: "locationId", label: "Location", kind: "text" },
        ],
        rows: rows.map((r) => ({
          productionOrderId: r.productionOrderId,
          requiredBy: r.requiredBy,
          quantity: r.quantity,
          unit: r.unit,
          status: r.orderStatus,
          locationId: r.locationId,
        })),
        truncated,
        sources: [
          materialRef(args.materialId),
          ...[...new Set(rows.map((r) => r.productionOrderId))].map((id) => ({ kind: "production_order" as const, id, label: id, href: null })),
        ],
      };
    },
  } satisfies ToolDef<{ materialId: string; from: string; to: string }>,
] as const;

function shipmentsDataset(
  title: string,
  all: Awaited<ReturnType<BusinessRecordReader["shipmentsForPurchaseOrder"]>>,
): DatasetDraft {
  const { rows, truncated } = capRows(all);
  return {
    tool: "",
    title,
    columns: [
      { key: "id", label: "Shipment", kind: "text" },
      { key: "purchaseOrderId", label: "PO", kind: "text" },
      { key: "status", label: "Status", kind: "status" },
      { key: "eta", label: "ETA", kind: "date" },
      { key: "quantity", label: "Quantity", kind: "number" },
      { key: "unit", label: "Unit", kind: "text" },
    ],
    rows: rows.map((s) => ({ id: s.id, purchaseOrderId: s.purchaseOrderId, status: s.status, eta: s.eta, quantity: s.quantity, unit: s.unit })),
    truncated,
    sources: rows.map((s) => shipmentRef(s.id)),
  };
}

function balancesDataset(
  title: string,
  all: Awaited<ReturnType<BusinessRecordReader["inventory"]>>,
  materialId: string | null,
): DatasetDraft {
  const { rows, truncated } = capRows(all);
  return {
    tool: "",
    title,
    columns: [
      { key: "id", label: "Balance", kind: "text" },
      { key: "materialId", label: "Material", kind: "text" },
      { key: "location", label: "Location", kind: "text" },
      { key: "lot", label: "Lot", kind: "text" },
      { key: "onHand", label: "On hand", kind: "number" },
      { key: "unit", label: "Unit", kind: "text" },
      { key: "quality", label: "Quality", kind: "status" },
    ],
    rows: rows.map((b) => ({
      id: b.id,
      materialId: b.materialId,
      location: text(b.locationName),
      lot: b.lot,
      onHand: b.onHand,
      unit: b.unit,
      quality: b.qualityStatus,
    })),
    truncated,
    sources: [
      ...(materialId ? [materialRef(materialId)] : []),
      ...rows.map((b) => ({ kind: "inventory" as const, id: b.id, label: `${b.id} · ${text(b.locationName)}`, href: null })),
    ],
  };
}

export type AssistantToolName = (typeof TOOLS)[number]["name"];
export const ASSISTANT_TOOL_NAMES: readonly AssistantToolName[] = TOOLS.map((t) => t.name);

TOOL_LABEL satisfies Record<AssistantToolName, string>;
export { TOOL_LABEL };

export function toolSpecs() {
  return TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
}

export class ToolArgumentError extends Error {}
export class UnknownToolError extends Error {}

/** Validates the model's raw JSON arguments and runs one allowlisted tool for the deps' tenant. */
export async function runAssistantTool(name: string, rawArguments: string, deps: AssistantToolDeps): Promise<DatasetDraft> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new UnknownToolError(name.slice(0, 64));
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawArguments || "{}");
  } catch {
    throw new ToolArgumentError("arguments_not_json");
  }
  const args = (tool.args as z.ZodType<unknown>).safeParse(parsed);
  if (!args.success) throw new ToolArgumentError("invalid_arguments");
  const draft = await (tool.run as (a: unknown, d: AssistantToolDeps) => Promise<DatasetDraft>)(args.data, deps);
  return { ...draft, tool: tool.name };
}
