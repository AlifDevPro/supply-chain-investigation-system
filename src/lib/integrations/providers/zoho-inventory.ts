import { z } from "zod";
import type { Unit } from "@/lib/domain";
import { normalizeUnit, signalInputSchema, type SignalInput } from "@/lib/domain/signal-input";
import type { PurchaseOrderRecord } from "@/lib/investigation/records";
import { emptyDataset, type BusinessDataset } from "@/lib/store/business-dataset";
import { AdapterFetchError, fetchProviderJson, providerErrorDetail } from "../fetch";
import { MAX_RECORDS_PER_SYNC, type AccountIdentity, type ProviderAdapter, type ProviderCall, type SyncBatch, type SyncContext } from "./types";

export const ZOHO_SOURCE_SYSTEM = "zoho_inventory";
/** Upper bound on distinct items read per sync (each is one API call). */
const MAX_ITEMS_PER_SYNC = 40;

const idSchema = z.union([z.string(), z.number()]).transform(String).pipe(z.string().min(1).max(40));
const text = (max: number) => z.string().max(max);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const envelope = z.object({ code: z.number(), message: z.string().max(500).optional() }).passthrough();

const organizationsSchema = z.object({
  organizations: z
    .array(z.object({ organization_id: idSchema, name: text(200), is_default_org: z.boolean().optional() }))
    .max(100),
});

const poSummarySchema = z.object({
  purchaseorder_id: idSchema,
  last_modified_time: text(40).optional(),
});
const poListSchema = z.object({
  purchaseorders: z.array(poSummarySchema).max(200),
  page_context: z.object({ has_more_page: z.boolean().optional() }).passthrough().optional(),
});

const poLineSchema = z.object({
  item_id: idSchema.optional(),
  name: text(300).optional(),
  sku: text(120).optional(),
  quantity: z.coerce.number().nonnegative(),
  unit: text(40).optional(),
  warehouse_id: idSchema.optional(),
});
const poDetailSchema = z.object({
  purchaseorder: z.object({
    purchaseorder_id: idSchema,
    purchaseorder_number: text(60).pipe(z.string().min(1)),
    vendor_id: idSchema,
    vendor_name: text(200).pipe(z.string().min(1)),
    status: text(40),
    received_status: text(40).optional(),
    delivery_date: z.union([isoDate, z.literal("")]).optional(),
    last_modified_time: text(40).optional(),
    line_items: z.array(poLineSchema).max(200),
  }),
});
export type ZohoPurchaseOrder = z.infer<typeof poDetailSchema>["purchaseorder"];

const itemSchema = z.object({
  item: z.object({
    item_id: idSchema,
    name: text(300).pipe(z.string().min(1)),
    sku: text(120).optional(),
    unit: text(40).optional(),
    warehouses: z
      .array(
        z.object({
          warehouse_id: idSchema,
          warehouse_name: text(200).pipe(z.string().min(1)),
          warehouse_stock_on_hand: z.coerce.number().optional(),
        }),
      )
      .max(100)
      .optional(),
  }),
});
export type ZohoItem = z.infer<typeof itemSchema>["item"];

function parse<T>(schema: z.ZodType<T>, body: unknown, what: string): T {
  const head = envelope.safeParse(body);
  if (head.success && head.data.code !== 0) {
    throw new AdapterFetchError("2xx", "source_unavailable", `Zoho ${what} request returned an error code.`, 200, providerErrorDetail(body));
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path.join(".").slice(0, 80) ?? "";
    throw new AdapterFetchError("2xx", "validation_error", `Zoho ${what} response failed validation.`, 200, path ? `invalid field ${path}` : null);
  }
  return parsed.data;
}

/** The Zoho login works, but no Zoho Inventory organization exists for it yet. */
export class ZohoNoOrganizationError extends AdapterFetchError {
  constructor() {
    super("2xx", "validation_error", "The Zoho account has no Inventory organization.", 200, "no organizations");
    this.name = "ZohoNoOrganizationError";
  }
}

function requireBase(call: ProviderCall): string {
  if (!call.apiBase) throw new AdapterFetchError(null, "validation_error", "Zoho connection has no API base.");
  return call.apiBase;
}

async function get(call: ProviderCall, path: string, query: Record<string, string>) {
  const url = new URL(`${requireBase(call)}/inventory/v1${path}`);
  url.search = new URLSearchParams(query).toString();
  return (await fetchProviderJson({ url: url.toString(), headers: { authorization: `Zoho-oauthtoken ${call.accessToken}` }, fetchImpl: call.fetchImpl })).body;
}

export function mapPoStatus(status: string, receivedStatus: string | undefined): BusinessDataset["purchaseOrders"][number]["status"] {
  const s = status.toLowerCase();
  const r = (receivedStatus ?? "").toLowerCase();
  if (s === "cancelled" || s === "void") return "cancelled";
  if (r === "received" || s === "received" || s === "closed") return "received";
  if (r === "partially_received" || s === "partially_received") return "partially_received";
  return "open";
}

const materialId = (item: { item_id: string; sku?: string }) => (item.sku?.trim() ? item.sku.trim() : `ZI-${item.item_id}`);

export interface MapResult {
  dataset: BusinessDataset;
  skipped: { unsupportedUnit: number; missingDeliveryDate: number; missingItem: number };
}

/**
 * Deterministic mapping from Zoho records to the organization's business records. Lines whose unit is not
 * supported, or that have no delivery date, are skipped and counted — never guessed.
 */
export function mapZohoRecords(organizationId: string, orders: ZohoPurchaseOrder[], items: Map<string, ZohoItem>, observedAt: string): MapResult {
  const dataset = emptyDataset();
  const skipped = { unsupportedUnit: 0, missingDeliveryDate: 0, missingItem: 0 };
  const suppliers = new Map<string, string>();
  const materials = new Map<string, BusinessDataset["materials"][number]>();
  const locations = new Map<string, BusinessDataset["locations"][number]>();
  const orgLocation = `ZORG-${organizationId}`;

  const materialFor = (item: ZohoItem): { id: string; unit: Unit } | null => {
    const unit = normalizeUnit(item.unit ?? "");
    if (!unit) return null;
    const id = materialId(item);
    if (!materials.has(id)) {
      materials.set(id, { id, description: item.name, variant: item.sku?.trim() || "Not specified in Zoho", baseUnit: unit });
    }
    return { id, unit };
  };

  for (const order of orders) {
    const supplierId = `ZV-${order.vendor_id}`;
    suppliers.set(supplierId, order.vendor_name);
    dataset.purchaseOrders.push({ id: order.purchaseorder_number, supplierId, status: mapPoStatus(order.status, order.received_status) });
    let lineNo = 0;
    for (const line of order.line_items) {
      lineNo += 1;
      const item = line.item_id ? items.get(line.item_id) : undefined;
      if (!item) {
        skipped.missingItem += 1;
        continue;
      }
      const material = materialFor(item);
      const lineUnit = normalizeUnit(line.unit ?? item.unit ?? "");
      if (!material || !lineUnit) {
        skipped.unsupportedUnit += 1;
        continue;
      }
      if (!order.delivery_date) {
        skipped.missingDeliveryDate += 1;
        continue;
      }
      let destination = orgLocation;
      const warehouse = line.warehouse_id ? item.warehouses?.find((w) => w.warehouse_id === line.warehouse_id) : undefined;
      if (warehouse) {
        destination = `ZW-${warehouse.warehouse_id}`;
        locations.set(destination, { id: destination, name: warehouse.warehouse_name, kind: "warehouse" });
      } else {
        locations.set(orgLocation, { id: orgLocation, name: "Zoho organization address (no warehouse on line)", kind: "warehouse" });
      }
      dataset.poLines.push({
        purchaseOrderId: order.purchaseorder_number,
        lineNo,
        materialId: material.id,
        quantity: line.quantity,
        unit: lineUnit,
        promisedDate: order.delivery_date,
        destinationLocationId: destination,
      });
    }
  }

  for (const item of items.values()) {
    const material = materialFor(item);
    if (!material) continue;
    for (const w of item.warehouses ?? []) {
      if (w.warehouse_stock_on_hand === undefined || w.warehouse_stock_on_hand < 0) continue;
      const locationId = `ZW-${w.warehouse_id}`;
      locations.set(locationId, { id: locationId, name: w.warehouse_name, kind: "warehouse" });
      dataset.balances.push({
        id: `ZB-${item.item_id}-${w.warehouse_id}`,
        materialId: material.id,
        locationId,
        lot: null,
        onHand: w.warehouse_stock_on_hand,
        unit: material.unit,
        // Zoho stock on hand carries no quality release state.
        qualityStatus: "unknown",
        countedAt: observedAt,
      });
    }
  }

  dataset.suppliers = [...suppliers].map(([id, name]) => ({ id, name }));
  dataset.materials = [...materials.values()];
  dataset.locations = [...locations.values()];
  return { dataset, skipped };
}

/** Signals for changes the ERP reports on an already-known purchase order. New orders are routine imports. */
export function changeSignals(order: ZohoPurchaseOrder, mapped: BusinessDataset, previous: PurchaseOrderRecord | null, modifiedAt: string | undefined): SignalInput[] {
  if (!previous) return [];
  const id = order.purchaseorder_number;
  const status = mapped.purchaseOrders.find((p) => p.id === id)?.status;
  const before = previous.lines.map((l) => l.promisedDate).sort()[0];
  const after = order.delivery_date || undefined;
  const lines = mapped.poLines.filter((l) => l.purchaseOrderId === id);
  const first = lines[0];
  const base = {
    sourceType: "erp_purchase_order" as const,
    sourceSystem: ZOHO_SOURCE_SYSTEM,
    ...(modifiedAt && !Number.isNaN(Date.parse(modifiedAt)) ? { sourceReportedAt: new Date(modifiedAt).toISOString() } : {}),
    references: { purchaseOrder: id, ...(first ? { material: first.materialId } : {}) },
    ...(first ? { quantity: { value: first.quantity, unit: first.unit } } : {}),
    dataMode: "live" as const,
  };
  const out: SignalInput[] = [];
  if (status === "cancelled" && previous.status !== "cancelled") {
    out.push({ ...base, sourceRecordId: `zoho:${order.purchaseorder_id}:cancelled`, label: `Zoho reports ${id} cancelled (${order.vendor_name})` });
  } else if (before && after && before !== after) {
    out.push({
      ...base,
      sourceRecordId: `zoho:${order.purchaseorder_id}:delivery:${after}`,
      label: `Zoho reports ${id} delivery date changed ${before} → ${after} (${order.vendor_name})`,
    });
  }
  return out.flatMap((s) => {
    const parsed = signalInputSchema.safeParse(s);
    return parsed.success ? [parsed.data] : [];
  });
}

function isNewer(modified: string | undefined, cursor: string | null): boolean {
  if (!cursor || !modified) return true;
  const a = Date.parse(modified);
  const b = Date.parse(cursor);
  return Number.isNaN(a) || Number.isNaN(b) ? true : a > b;
}

export const zohoInventoryAdapter: ProviderAdapter = {
  async identify(call): Promise<AccountIdentity> {
    const orgs = parse(organizationsSchema, await get(call, "/organizations", {}), "organizations").organizations;
    const org = orgs.find((o) => o.is_default_org) ?? orgs[0];
    if (!org) throw new ZohoNoOrganizationError();
    return { accountLabel: `${org.name} (${org.organization_id})`, settings: { organizationId: org.organization_id, organizationName: org.name } };
  },

  async fetchBatch(ctx: SyncContext): Promise<SyncBatch> {
    const organizationId = String(ctx.connection.settings.organizationId ?? "");
    if (!/^\d{1,30}$/.test(organizationId)) {
      throw new AdapterFetchError(null, "validation_error", "The Zoho connection has no valid organization.");
    }
    const list = parse(
      poListSchema,
      await get(ctx, "/purchaseorders", {
        organization_id: organizationId,
        per_page: "50",
        sort_column: "last_modified_time",
        sort_order: "D",
      }),
      "purchase order list",
    );
    const changed = list.purchaseorders.filter((p) => isNewer(p.last_modified_time, ctx.connection.syncCursor));
    // Oldest changes first, so a capped sync resumes from where it stopped.
    changed.sort((a, b) => Date.parse(a.last_modified_time ?? "") - Date.parse(b.last_modified_time ?? ""));
    const batch = changed.slice(0, MAX_RECORDS_PER_SYNC);

    const orders: ZohoPurchaseOrder[] = [];
    for (const summary of batch) {
      const detail = parse(poDetailSchema, await get(ctx, `/purchaseorders/${encodeURIComponent(summary.purchaseorder_id)}`, { organization_id: organizationId }), "purchase order");
      orders.push(detail.purchaseorder);
    }

    const itemIds = [...new Set(orders.flatMap((o) => o.line_items.map((l) => l.item_id).filter((x): x is string => Boolean(x))))];
    const items = new Map<string, ZohoItem>();
    for (const itemId of itemIds.slice(0, MAX_ITEMS_PER_SYNC)) {
      const item = parse(itemSchema, await get(ctx, `/items/${encodeURIComponent(itemId)}`, { organization_id: organizationId }), "item").item;
      items.set(item.item_id, item);
    }

    const observedAt = ctx.now.toISOString();
    const { dataset, skipped } = mapZohoRecords(organizationId, orders, items, observedAt);
    const signals: SignalInput[] = [];
    for (const order of orders) {
      const previous = await ctx.previousPurchaseOrder(order.purchaseorder_number);
      signals.push(...changeSignals(order, dataset, previous, order.last_modified_time));
    }

    const lastModified = batch.map((b) => b.last_modified_time).filter((x): x is string => Boolean(x) && !Number.isNaN(Date.parse(x!))).pop();
    return {
      signals,
      records: dataset,
      cursor: lastModified ?? undefined,
      metadata: {
        purchaseOrders: orders.length,
        moreAvailable: changed.length > batch.length || list.page_context?.has_more_page === true && changed.length === list.purchaseorders.length,
        items: items.size,
        itemsDeferred: Math.max(0, itemIds.length - MAX_ITEMS_PER_SYNC),
        skippedUnsupportedUnit: skipped.unsupportedUnit,
        skippedMissingDeliveryDate: skipped.missingDeliveryDate,
        skippedMissingItem: skipped.missingItem,
      },
    };
  },
};
