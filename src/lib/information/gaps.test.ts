import { describe, expect, it } from "vitest";
import type { Retrieved } from "@/lib/investigation/retrieve";
import { caseSignal, NOW } from "@/lib/investigation/test-helpers";
import { heldSignalNeedsInformation, INFORMATION_SOURCE_SYSTEM, informationGaps, sameGaps } from "./gaps";

const EMPTY: Retrieved = {
  references: {},
  purchaseOrder: null,
  line: null,
  shipments: [],
  shipmentsSearched: false,
  shipment: null,
  lot: null,
  material: null,
  materialId: null,
  locationId: null,
  inventory: null,
  reservations: null,
  requirements: null,
  requirementWindow: null,
  skipped: [],
};

const keys = (gaps: { key: string }[]) => gaps.map((g) => g.key);

describe("informationGaps (info-gaps.v1)", () => {
  it("asks for the order, the supplier and the quantity when a delay email names none of them", () => {
    const s = caseSignal("SIG-1", { label: "Navy fabric shipment delayed by a week" });
    expect(keys(informationGaps([s], null))).toEqual(["purchase_order_missing", "supplier_unknown", "quantity_missing"]);
  });

  it("treats '2 day letter' as a delay and asks for the missing quantity, not what the message is about", () => {
    const s = caseSignal("SIG-1", {
      label: "(no subject)",
      excerpt: "Your order 11222 will be arrived 2 day letter",
      references: { purchaseOrder: "PO-11222" },
    });
    expect(keys(informationGaps([s], null))).toEqual(["quantity_missing"]);
  });

  it("asks whether the supplier confirmed a hedged delay", () => {
    const s = caseSignal("SIG-1", { label: "Possible delay on PO-77410", quantity: { value: 800, unit: "m" }, references: { purchaseOrder: "PO-77410" } });
    expect(keys(informationGaps([s], null))).toEqual(["delay_unconfirmed"]);
  });

  it("names a purchase order that was not found in the records, instead of asking for one", () => {
    const s = caseSignal("SIG-1", { label: "PO-99999 delayed four days", references: { purchaseOrder: "PO-99999" }, quantity: { value: 10, unit: "m" } });
    const gaps = informationGaps([s], { ...EMPTY, purchaseOrder: { key: "PO-99999", found: false, record: null } });
    expect(keys(gaps)).toEqual(["purchase_order_not_found", "supplier_unknown"]);
    expect(gaps[0]).toMatchObject({ subject: "PO-99999", field: "purchaseOrder" });
    expect(gaps[0]?.question).toContain("PO-99999");
  });

  it("asks only to resolve a mismatch between the matched sender vendor and the PO supplier", () => {
    const s = caseSignal("SIG-1", { label: "PO-1 delayed", references: { purchaseOrder: "PO-1", supplier: "ZV-MATCHED" } });
    const retrieved = {
      ...EMPTY,
      purchaseOrder: { key: "PO-1", found: true, record: { id: "PO-1", supplierId: "ZV-OTHER", supplierName: "Other Vendor", status: "open", lines: [], meta: { sourceTable: "purchase_orders", recordId: "PO-1", recordVersion: 1, updatedAt: "2026-12-26T00:00:00.000Z" } } },
    } as Retrieved;
    expect(informationGaps([s], retrieved)[0]?.question).toContain("belongs to Other Vendor");
  });

  it("asks for a material that is not in the material master", () => {
    const s = caseSignal("SIG-1", { label: "PO-77410 delayed", references: { purchaseOrder: "PO-77410", material: "XX-0000" }, quantity: { value: 1, unit: "m" } });
    const retrieved: Retrieved = {
      ...EMPTY,
      purchaseOrder: { key: "PO-77410", found: true, record: null },
      material: { key: "XX-0000", found: false, record: null },
      materialId: "XX-0000",
    };
    expect(informationGaps([s], retrieved)).toEqual([expect.objectContaining({ key: "material_unknown", subject: "XX-0000" })]);
  });

  it("asks nothing when the records confirm the order, material and line", () => {
    const s = caseSignal("SIG-1", { label: "PO-77410 delayed four days", references: { purchaseOrder: "PO-77410" } });
    const retrieved = {
      ...EMPTY,
      purchaseOrder: { key: "PO-77410", found: true, record: null },
      material: { key: "NV-4410", found: true, record: null },
      materialId: "NV-4410",
      line: {} as Retrieved["line"],
    } as Retrieved;
    expect(informationGaps([s], retrieved)).toEqual([]);
  });

  it("does not re-ask supplier or confirmation questions after a newer team answer", () => {
    const report = caseSignal("SIG-1", { label: "Possible delay, maybe a week" }, {}, "2026-10-24T05:00:00.000Z");
    const answer = caseSignal("SIG-2", { label: "Team answer to IR-1", sourceType: "manual_report", sourceSystem: INFORMATION_SOURCE_SYSTEM, references: { purchaseOrder: "PO-77410" } }, {}, NOW.toISOString());
    expect(keys(informationGaps([answer, report], null))).toEqual(["quantity_missing"]);
  });

  it("asks about disruption or hedged messages and about emails the rules could not place, never about team answers", () => {
    expect(heldSignalNeedsInformation(caseSignal("A", { label: "Shipment pushed back" }))).toBe(true);
    expect(heldSignalNeedsInformation(caseSignal("B", { label: "Monthly price list attached" }))).toBe(true);
    expect(heldSignalNeedsInformation(caseSignal("D", { label: "Monthly price list attached", sourceType: "erp_purchase_order" }))).toBe(false);
    expect(heldSignalNeedsInformation(caseSignal("C", { label: "Delay confirmed", sourceSystem: INFORMATION_SOURCE_SYSTEM }))).toBe(false);
  });

  it("asks only what happened when a held email reports no recognizable problem", () => {
    const gaps = informationGaps([caseSignal("SIG-1", { label: "About order 4471, please check", references: undefined, quantity: undefined })], null);
    expect(gaps).toEqual([expect.objectContaining({ key: "relevance_unclear", field: "note", subject: null })]);
    const later = informationGaps([caseSignal("SIG-1", { label: "About order 4471, please check", references: { purchaseOrder: "PO-77410" } })], EMPTY);
    expect(keys(later)).not.toContain("relevance_unclear");
  });

  it("compares gap lists by key and subject, ignoring order", () => {
    expect(sameGaps([{ key: "supplier_unknown", subject: null }, { key: "purchase_order_not_found", subject: "PO-1" }], [{ key: "purchase_order_not_found", subject: "PO-1" }, { key: "supplier_unknown", subject: null }])).toBe(true);
    expect(sameGaps([{ key: "purchase_order_not_found", subject: "PO-1" }], [{ key: "purchase_order_not_found", subject: "PO-2" }])).toBe(false);
  });
});
