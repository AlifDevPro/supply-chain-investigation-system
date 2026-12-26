import { type SupplySearch } from "@/lib/investigation/records";
import type { BusinessRecordReader } from "@/lib/investigation/reader";
import {
  MAX_ROWS_PER_CALL,
  type InventoryBalanceRecord,
  type RecordMeta,
  type RequirementRecord,
  type ShipmentRecord,
} from "@/lib/investigation/records";
import { emptyDataset, type BusinessDataset, type BusinessRecordWriter, type UpsertResult } from "@/lib/store/business-dataset";
import { CATALOG_ROW_LIMIT, emptyCatalog, type BusinessRecordCatalog, type CatalogSnapshot } from "./catalog-types";
import { supplierEmailHash } from "@/lib/integrations/email-match";

interface TenantData {
  synthetic?: boolean;
  dataset: BusinessDataset;
  updatedAt: string;
}

const LIMIT = MAX_ROWS_PER_CALL + 1;

/**
 * In-memory business-record reader over a synthetic dataset, per tenant. Used by unit tests and the
 * `DATA_SOURCE=memory` development mode. Same semantics as the Postgres reader.
 */
export class InMemoryBusinessRecordReader implements BusinessRecordReader, BusinessRecordCatalog, BusinessRecordWriter {
  private readonly tenants = new Map<string, TenantData>();

  load(tenantId: string, dataset: BusinessDataset, updatedAt: string): void {
    this.tenants.set(tenantId, { dataset: structuredClone(dataset), updatedAt, synthetic: true });
  }

  /** Merges rows by key (same semantics as the Postgres upsert with refresh). */
  /** The memory store keeps no per-row provenance; the source system argument is accepted for interface parity. */
  async upsertFromSource(tenantId: string, incoming: BusinessDataset): Promise<UpsertResult> {
    const current = this.tenants.get(tenantId) ?? { dataset: emptyDataset(), updatedAt: new Date().toISOString() };
    const result: UpsertResult = { inserted: 0, updated: 0, unchanged: 0 };
    const merge = <T>(rows: T[], next: T[], key: (row: T) => string) => {
      for (const row of next) {
        const i = rows.findIndex((r) => key(r) === key(row));
        if (i < 0) {
          rows.push(structuredClone(row));
          result.inserted += 1;
        } else if (JSON.stringify(rows[i]) !== JSON.stringify(row)) {
          rows[i] = structuredClone(row);
          result.updated += 1;
        } else {
          result.unchanged += 1;
        }
      }
    };
    const d = current.dataset;
    merge(d.suppliers, incoming.suppliers, (r) => r.id);
    merge(d.materials, incoming.materials, (r) => r.id);
    merge(d.locations, incoming.locations, (r) => r.id);
    merge(d.purchaseOrders, incoming.purchaseOrders, (r) => r.id);
    merge(d.poLines, incoming.poLines, (r) => `${r.purchaseOrderId}/${r.lineNo}`);
    merge(d.productionOrders, incoming.productionOrders, (r) => r.id);
    merge(d.requirements, incoming.requirements, (r) => `${r.productionOrderId}/${r.materialId}`);
    merge(d.balances, incoming.balances, (r) => r.id);
    merge(d.reservations, incoming.reservations, (r) => r.id);
    merge(d.shipments, incoming.shipments, (r) => r.id);
    this.tenants.set(tenantId, { dataset: d, updatedAt: new Date().toISOString() });
    return result;
  }

  hasData(tenantId: string): boolean {
    return this.tenants.has(tenantId);
  }

  async supplierByEmail(tenantId: string, email: string) {
    const hash = supplierEmailHash(email);
    const matches = hash ? (this.data(tenantId)?.dataset.suppliers.filter((s) => s.emailHashes?.includes(hash)) ?? []) : [];
    return matches.length === 1 ? { id: matches[0]!.id, name: matches[0]!.name } : null;
  }

  private data(tenantId: string) {
    return this.tenants.get(tenantId) ?? null;
  }

  private meta(t: TenantData, sourceTable: string, recordId: string): RecordMeta {
    return { sourceTable, recordId, ...(t.synthetic ? { dataMode: "synthetic" as const } : {}), recordVersion: 1, updatedAt: t.updatedAt };
  }

  private balance(t: TenantData, b: BusinessDataset["balances"][number]): InventoryBalanceRecord {
    return {
      meta: this.meta(t, "inventory_balances", b.id),
      id: b.id,
      materialId: b.materialId,
      locationId: b.locationId,
      locationName: t.dataset.locations.find((l) => l.id === b.locationId)?.name ?? b.locationId,
      lot: b.lot,
      onHand: b.onHand,
      unit: b.unit,
      qualityStatus: b.qualityStatus,
      countedAt: b.countedAt,
    };
  }

  private shipmentRecord(t: TenantData, s: BusinessDataset["shipments"][number]): ShipmentRecord {
    return { meta: this.meta(t, "shipments", s.id), ...structuredClone(s) };
  }

  async alternateLines(tenantId: string, search: SupplySearch) {
    const t = this.data(tenantId);
    if (!t) return [];
    const d = t.dataset;
    return d.poLines.flatMap((line) => {
      if (line.materialId !== search.materialId || line.destinationLocationId !== search.locationId || !line.unit || !line.promisedDate ||
          line.promisedDate < search.today || line.promisedDate > search.deadline || line.quantity <= 0) return [];
      const po = d.purchaseOrders.find((p) => p.id === line.purchaseOrderId);
      if (!po || po.status !== "open" || po.supplierId === search.excludeSupplier ||
          d.shipments.some((s) => s.purchaseOrderId === po.id &&
            (s.status === "delivered" || s.status === "cancelled" || s.status === "delayed" || (s.eta && s.eta > search.deadline)))) return [];
      const supplier = d.suppliers.find((s) => s.id === po.supplierId);
      return supplier ? [{ ...line, supplierId: supplier.id, supplierName: supplier.name,
        reportedUnit: line.reportedUnit ?? null,
        meta: this.meta(t, "purchase_order_lines", `${po.id}/${line.lineNo}`) }] : [];
    }).sort((a,b) => a.promisedDate!.localeCompare(b.promisedDate!) ||
      a.purchaseOrderId.localeCompare(b.purchaseOrderId) || a.lineNo - b.lineNo).slice(0, LIMIT);
  }

  async purchaseOrder(tenantId: string, id: string) {
    const t = this.data(tenantId);
    const po = t?.dataset.purchaseOrders.find((p) => p.id === id);
    if (!t || !po) return null;
    const supplier = t.dataset.suppliers.find((s) => s.id === po.supplierId);
    return {
      meta: this.meta(t, "purchase_orders", po.id),
      id: po.id,
      supplierId: po.supplierId,
      supplierName: supplier?.name ?? po.supplierId,
      status: po.status,
      lines: t.dataset.poLines
        .filter((l) => l.purchaseOrderId === id)
        .sort((a, b) => a.lineNo - b.lineNo)
        .slice(0, LIMIT)
        .map((l) => ({ meta: this.meta(t, "purchase_order_lines", `${l.purchaseOrderId}/${l.lineNo}`), ...structuredClone(l), reportedUnit: l.reportedUnit ?? null })),
    };
  }

  async material(tenantId: string, id: string) {
    const t = this.data(tenantId);
    const m = t?.dataset.materials.find((x) => x.id === id);
    return t && m ? { meta: this.meta(t, "materials", m.id), ...structuredClone(m) } : null;
  }

  async inventory(tenantId: string, materialId: string) {
    const t = this.data(tenantId);
    if (!t) return [];
    return t.dataset.balances
      .filter((b) => b.materialId === materialId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, LIMIT)
      .map((b) => this.balance(t, b));
  }

  async reservations(tenantId: string, materialId: string, locationId: string) {
    const t = this.data(tenantId);
    if (!t) return [];
    return t.dataset.reservations
      .filter((r) => r.materialId === materialId && r.locationId === locationId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, LIMIT)
      .map((r) => ({ meta: this.meta(t, "inventory_reservations", r.id), ...structuredClone(r) }));
  }

  async requirements(tenantId: string, materialId: string, window: { from: string; to: string }): Promise<RequirementRecord[]> {
    const t = this.data(tenantId);
    if (!t) return [];
    return t.dataset.requirements
      .filter((r) => r.materialId === materialId && r.requiredBy >= window.from && r.requiredBy <= window.to)
      .flatMap((r) => {
        const order = t.dataset.productionOrders.find((p) => p.id === r.productionOrderId);
        if (!order || order.status === "completed" || order.status === "cancelled") return [];
        return [{
          meta: this.meta(t, "production_requirements", `${r.productionOrderId}/${r.materialId}`),
          ...structuredClone(r),
          locationId: order.locationId,
          orderStatus: order.status,
        }];
      })
      .sort((a, b) => (a.requiredBy < b.requiredBy ? -1 : a.requiredBy > b.requiredBy ? 1 : a.productionOrderId.localeCompare(b.productionOrderId)))
      .slice(0, LIMIT);
  }

  async shipmentsForPurchaseOrder(tenantId: string, purchaseOrderId: string) {
    const t = this.data(tenantId);
    if (!t) return [];
    return t.dataset.shipments
      .filter((s) => s.purchaseOrderId === purchaseOrderId)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, LIMIT)
      .map((s) => this.shipmentRecord(t, s));
  }

  async shipment(tenantId: string, id: string) {
    const t = this.data(tenantId);
    const s = t?.dataset.shipments.find((x) => x.id === id);
    return t && s ? this.shipmentRecord(t, s) : null;
  }

  async snapshot(tenantId: string): Promise<CatalogSnapshot> {
    const t = this.data(tenantId);
    if (!t) return emptyCatalog();
    const d = structuredClone(t.dataset);
    const tables = Object.values(d) as unknown[][];
    const cut = <T>(rows: T[]) => rows.slice(0, CATALOG_ROW_LIMIT);
    const empty = tables.every((rows) => rows.length === 0);
    return {
      suppliers: cut(d.suppliers), materials: cut(d.materials), locations: cut(d.locations), purchaseOrders: cut(d.purchaseOrders),
      poLines: cut(d.poLines), productionOrders: cut(d.productionOrders), requirements: cut(d.requirements), balances: cut(d.balances),
      reservations: cut(d.reservations), shipments: cut(d.shipments),
      updatedAt: empty ? null : t.updatedAt,
      truncated: tables.some((rows) => rows.length > CATALOG_ROW_LIMIT),
    };
  }

  async lotBalances(tenantId: string, lot: string) {
    const t = this.data(tenantId);
    if (!t) return [];
    return t.dataset.balances
      .filter((b) => b.lot === lot)
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, LIMIT)
      .map((b) => this.balance(t, b));
  }
}
