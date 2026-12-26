import type { Unit } from "@/lib/domain";

/**
 * Tenant business records in the shape the readers and the catalog use. Populated by connected sources
 * (for example Zoho Inventory) or, in tests and development seeding only, by synthetic data.
 */
export interface BusinessDataset {
  suppliers: Array<{ id: string; name: string; emailHashes?: string[] }>;
  materials: Array<{ id: string; description: string; variant: string; baseUnit: Unit | null }>;
  locations: Array<{ id: string; name: string; kind: "factory" | "warehouse" }>;
  purchaseOrders: Array<{ id: string; supplierId: string; status: "open" | "partially_received" | "received" | "cancelled" }>;
  poLines: Array<{ purchaseOrderId: string; lineNo: number; materialId: string; quantity: number; unit: Unit | null; reportedUnit?: string | null; promisedDate: string | null; destinationLocationId: string }>;
  productionOrders: Array<{ id: string; locationId: string; dueDate: string; status: "planned" | "released" | "in_progress" | "completed" | "cancelled" }>;
  requirements: Array<{ productionOrderId: string; materialId: string; quantity: number; unit: Unit; requiredBy: string }>;
  balances: Array<{ id: string; materialId: string; locationId: string; lot: string | null; onHand: number; unit: Unit; qualityStatus: "released" | "hold" | "unknown"; countedAt: string }>;
  reservations: Array<{ id: string; materialId: string; locationId: string; productionOrderId: string; quantity: number; unit: Unit }>;
  shipments: Array<{ id: string; purchaseOrderId: string; status: "booked" | "in_transit" | "delayed" | "delivered" | "cancelled"; eta: string | null; quantity: number | null; unit: Unit | null }>;
}

export interface UpsertResult {
  inserted: number;
  updated: number;
  unchanged: number;
}

/** Writes business records reported by a connected source (live data, with the source system as provenance). */
export interface BusinessRecordWriter {
  upsertFromSource(tenantId: string, dataset: BusinessDataset, sourceSystem: string): Promise<UpsertResult>;
}

export function emptyDataset(): BusinessDataset {
  return {
    suppliers: [], materials: [], locations: [], purchaseOrders: [], poLines: [], productionOrders: [],
    requirements: [], balances: [], reservations: [], shipments: [],
  };
}
