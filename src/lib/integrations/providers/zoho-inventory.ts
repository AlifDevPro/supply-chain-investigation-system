import { z } from "zod";
import type { Unit } from "@/lib/domain";
import { normalizeUnit, signalInputSchema, type SignalInput } from "@/lib/domain/signal-input";
import type { PurchaseOrderRecord } from "@/lib/investigation/records";
import { supplierEmailHash } from "@/lib/integrations/email-match";
import { emptyDataset, type BusinessDataset } from "@/lib/store/business-dataset";
import { AdapterFetchError, fetchProviderJson, providerErrorDetail } from "../fetch";
import { MAX_RECORDS_PER_SYNC, type AccountIdentity, type ProviderAdapter, type ProviderCall, type SyncBatch, type SyncContext } from "./types";

export const ZOHO_SOURCE_SYSTEM = "zoho_inventory";
export const ZOHO_PURCHASE_RECEIVES_SCOPE = "ZohoInventory.purchasereceives.READ";
export const ZOHO_CONTACTS_READ_SCOPE = "ZohoInventory.contacts.READ";
export const ZOHO_SYNC_VERSION = "zoho-records-v4";
/** Upper bound on distinct items read per sync (each is one API call). */
const MAX_ITEMS_PER_SYNC = 40;
const MAX_VENDOR_CONTACT_PAGES = 5;

const idSchema = z.union([z.string(), z.number()]).transform(String).pipe(z.string().min(1).max(40));
const text = (max: number) => z.string().max(max);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const contactEmail = z.union([z.string().trim().email().max(254), z.literal("")]).nullish();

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
const purchaseReceiveLineSchema = z.object({
  line_item_id: idSchema.optional(),
  item_id: idSchema.optional(),
  quantity: z.coerce.number().nonnegative(),
  unit: text(40).optional(),
});
const purchaseReceiveSchema = z.object({
  receive_id: idSchema,
  receive_number: text(60).optional(),
  date: isoDate,
  status: text(40).optional(),
  line_items: z.array(purchaseReceiveLineSchema).max(200),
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
    expected_delivery_date: z.union([isoDate, z.literal("")]).optional(),
    last_modified_time: text(40).optional(),
    line_items: z.array(poLineSchema).max(200),
    purchasereceives: z.array(purchaseReceiveSchema).max(200).optional(),
  }),
});
export type ZohoPurchaseOrder = z.infer<typeof poDetailSchema>["purchaseorder"];
const contactSchema = z.object({
  contact: z.object({
    contact_id: idSchema,
    contact_name: text(200).optional(),
    contact_type: text(40).optional(),
    email: contactEmail,
    contact_persons: z.array(z.object({ email: contactEmail })).max(100).optional(),
  }),
});
type ZohoContact = z.infer<typeof contactSchema>["contact"];
const contactListSchema = z.object({
  contacts: z.array(z.object({
    contact_id: idSchema,
    contact_name: text(200).optional(),
    contact_type: text(40),
    email: contactEmail,
  })).max(200),
  page_context: z.object({ has_more_page: z.boolean().optional() }).passthrough().optional(),
});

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
  skipped: { missingItem: number };
  linesWithUnknownUnit: number;
  linesMissingDeliveryDate: number;
}

/**
 * Deterministic mapping from Zoho records to the organization's business records. Preserve valid PO lines
 * even when Zoho has no promise date; represent that missing fact as null instead of dropping the line.
 */
export function mapZohoRecords(
  organizationId: string,
  orders: ZohoPurchaseOrder[],
  items: Map<string, ZohoItem>,
  contacts: Map<string, ZohoContact>,
  observedAt: string,
  includePurchaseReceives = true,
): MapResult {
  const dataset = emptyDataset();
  const skipped = { missingItem: 0 };
  let linesWithUnknownUnit = 0;
  let linesMissingDeliveryDate = 0;
  const suppliers = new Map<string, string>();
  const materials = new Map<string, BusinessDataset["materials"][number]>();
  const locations = new Map<string, BusinessDataset["locations"][number]>();
  const orgLocation = `ZORG-${organizationId}`;

  const materialFor = (item: ZohoItem, fallbackUnit?: string): { id: string; unit: Unit | null } => {
    const unit = normalizeUnit(item.unit ?? "") ?? normalizeUnit(fallbackUnit ?? "");
    const id = materialId(item);
    if (!materials.has(id)) {
      materials.set(id, { id, description: item.name, variant: item.sku?.trim() || "Not specified in Zoho", baseUnit: unit });
    }
    return { id, unit };
  };

  for (const order of orders) {
    const supplierId = `ZV-${order.vendor_id}`;
    const contact = contacts.get(order.vendor_id);
    const emailHashes = [...new Set([contact?.email, ...(contact?.contact_persons ?? []).map((p) => p.email)]
      .flatMap((email) => email ? [supplierEmailHash(email)] : []).filter((hash): hash is string => Boolean(hash)))];
    suppliers.set(supplierId, order.vendor_name);
    // The Zoho contact is the authority for this mapping. Keep only normalized hashes, never the addresses.
    if (emailHashes.length) dataset.suppliers.push({ id: supplierId, name: order.vendor_name, emailHashes });
    dataset.purchaseOrders.push({ id: order.purchaseorder_number, supplierId, status: mapPoStatus(order.status, order.received_status) });
    let lineNo = 0;
    for (const line of order.line_items) {
      lineNo += 1;
      const item = line.item_id ? items.get(line.item_id) : undefined;
      if (!item) {
        skipped.missingItem += 1;
        continue;
      }
      const material = materialFor(item, line.unit);
      const lineUnit = normalizeUnit(line.unit ?? item.unit ?? "");
      if (!lineUnit) linesWithUnknownUnit += 1;
      const promisedDate = order.expected_delivery_date || order.delivery_date || null;
      if (!promisedDate) linesMissingDeliveryDate += 1;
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
        reportedUnit: line.unit ?? item.unit ?? null,
        promisedDate,
        destinationLocationId: destination,
      });
    }
    // Zoho exposes purchase receives nested on the purchase order. Keep these as source-reported inbound
    // receipt records; a missing record is not evidence that an in-transit shipment was lost.
    for (const receive of includePurchaseReceives ? order.purchasereceives ?? [] : []) {
      const receiveStatus = (receive.status ?? "").toLowerCase();
      if (receiveStatus !== "received" && receiveStatus !== "in_transit" && receiveStatus !== "cancelled") continue;
      for (const [index, line] of receive.line_items.entries()) {
        const item = line.item_id ? items.get(line.item_id) : undefined;
        const material = item ? materialFor(item, line.unit) : null;
        const unit = normalizeUnit(line.unit ?? item?.unit ?? "");
        if (!material) continue;
        dataset.shipments.push({
          id: `ZPR-${receive.receive_id}-${line.line_item_id ?? index + 1}`,
          purchaseOrderId: order.purchaseorder_number,
          status: receiveStatus === "received" ? "delivered" : receiveStatus === "cancelled" ? "cancelled" : "in_transit",
          eta: receiveStatus === "received" ? receive.date : null,
          quantity: line.quantity,
          unit,
        });
      }
    }
  }

  for (const contact of contacts.values()) {
    if (contact.contact_type?.toLowerCase() !== "vendor") continue;
    const id = `ZV-${contact.contact_id}`;
    const name = contact.contact_name?.trim() || suppliers.get(id) || id;
    suppliers.set(id, name);
    const hashes = [...new Set([contact.email, ...(contact.contact_persons ?? []).map((person) => person.email)]
      .flatMap((email) => email ? [supplierEmailHash(email)] : []).filter((hash): hash is string => Boolean(hash)))];
    const existing = dataset.suppliers.find((supplier) => supplier.id === id);
    if (hashes.length) {
      if (existing) existing.emailHashes = hashes;
      else dataset.suppliers.push({ id, name, emailHashes: hashes });
    }
  }

  for (const item of items.values()) {
    const material = materialFor(item);
    if (!material?.unit) continue;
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

  dataset.suppliers = [...suppliers].map(([id, name]) => {
    const withEmails = dataset.suppliers.find((s) => s.id === id);
    return withEmails ?? { id, name };
  });
  dataset.materials = [...materials.values()];
  dataset.locations = [...locations.values()];
  return { dataset, skipped, linesWithUnknownUnit, linesMissingDeliveryDate };
}

/** Signals for changes the ERP reports on an already-known purchase order. New orders are routine imports. */
export function changeSignals(order: ZohoPurchaseOrder, mapped: BusinessDataset, previous: PurchaseOrderRecord | null, modifiedAt: string | undefined): SignalInput[] {
  if (!previous) return [];
  const id = order.purchaseorder_number;
  const status = mapped.purchaseOrders.find((p) => p.id === id)?.status;
  const before = previous.lines.map((l) => l.promisedDate).filter((date): date is string => Boolean(date)).sort()[0];
  const after = order.expected_delivery_date || order.delivery_date || undefined;
  const lines = mapped.poLines.filter((l) => l.purchaseOrderId === id);
  const first = lines[0];
  const base = {
    sourceType: "erp_purchase_order" as const,
    sourceSystem: ZOHO_SOURCE_SYSTEM,
    ...(modifiedAt && !Number.isNaN(Date.parse(modifiedAt)) ? { sourceReportedAt: new Date(modifiedAt).toISOString() } : {}),
    references: { purchaseOrder: id, ...(first ? { material: first.materialId } : {}) },
    ...(first?.unit ? { quantity: { value: first.quantity, unit: first.unit } } : {}),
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
  syncVersion: ZOHO_SYNC_VERSION,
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

    const contacts = new Map<string, ZohoContact>();
    const vendorContactsScopeGranted = ctx.connection.scopes.some(
      (scope) => scope.toLowerCase() === ZOHO_CONTACTS_READ_SCOPE.toLowerCase(),
    );
    if (vendorContactsScopeGranted) {
      for (let page = 1; page <= MAX_VENDOR_CONTACT_PAGES; page += 1) {
        const listed = parse(contactListSchema, await get(ctx, "/contacts", {
          organization_id: organizationId, per_page: "200", page: String(page),
        }), "vendor list");
        for (const contact of listed.contacts) {
          if (contact.contact_type.toLowerCase() === "vendor") contacts.set(contact.contact_id, contact);
        }
        if (listed.page_context?.has_more_page !== true) break;
      }
      const vendorIds = [...new Set(orders.map((order) => order.vendor_id))].slice(0, MAX_ITEMS_PER_SYNC);
      for (const vendorId of vendorIds) {
        const contact = parse(contactSchema, await get(ctx, `/contacts/${encodeURIComponent(vendorId)}`, { organization_id: organizationId }), "vendor contact").contact;
        if (contact.contact_type && contact.contact_type.toLowerCase() !== "vendor") continue;
        const listed = contacts.get(contact.contact_id);
        contacts.set(contact.contact_id, { ...listed, ...contact, email: contact.email ?? listed?.email });
      }
    }

    const observedAt = ctx.now.toISOString();
    const purchaseReceivesScopeGranted = ctx.connection.scopes.some(
      (scope) => scope.toLowerCase() === ZOHO_PURCHASE_RECEIVES_SCOPE.toLowerCase(),
    );
    const { dataset, skipped, linesWithUnknownUnit, linesMissingDeliveryDate } = mapZohoRecords(organizationId, orders, items, contacts, observedAt, purchaseReceivesScopeGranted);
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
        purchaseReceivesScopeGranted,
        vendorContactsScopeGranted,
        moreAvailable: changed.length > batch.length || list.page_context?.has_more_page === true && changed.length === list.purchaseorders.length,
        items: items.size,
        itemsDeferred: Math.max(0, itemIds.length - MAX_ITEMS_PER_SYNC),
        vendorContacts: contacts.size,
        linesWithUnknownUnit,
        linesMissingDeliveryDate,
        skippedMissingItem: skipped.missingItem,
      },
    };
  },
};
