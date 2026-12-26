import { describe, expect, it } from "vitest";
import { extractHints, isSupplyRelated, looksSupplyRelated } from "./gmail";

describe("extractHints", () => {
  it("reads 'order 11222' as a reported purchase order when the message never writes PO", () => {
    expect(extractHints("Your order 11222 will be arrived 2 day letter").references).toEqual({ purchaseOrder: "PO-11222" });
  });

  it("keeps an explicit PO number ahead of a bare order number", () => {
    expect(extractHints("Your order 11222 refers to PO-77410").references).toEqual({ purchaseOrder: "PO-77410" });
  });

  it("does not turn a short, production, work or sales order number into a purchase order", () => {
    expect(extractHints("order 12 is ready").references).toBeUndefined();
    expect(extractHints("production order 11222 is queued").references).toBeUndefined();
    expect(extractHints("work order 11222").references).toBeUndefined();
    expect(extractHints("sales order 11222").references).toBeUndefined();
  });
});

describe("looksSupplyRelated", () => {
  it("keeps the ungrammatical delay because it mentions an order", () => {
    expect(looksSupplyRelated("Your order 11222 will be arrived 2 day letter")).toBe(true);
  });
});

describe("inbox screening", () => {
  it("uses model context for ambiguous messages and preserves high-impact signals", async () => {
    expect(await isSupplyRelated(async () => true, "The mill cannot make Friday")).toBe(true);
    expect(await isSupplyRelated(async () => false, "Place your order for office coffee")).toBe(false);
    expect(await isSupplyRelated(async () => false, "PO-77410 delayed")).toBe(true);
    expect(await isSupplyRelated(async () => null, "Warehouse notice")).toBe(true);
  });
});
