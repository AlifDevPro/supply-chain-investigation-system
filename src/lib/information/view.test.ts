import { describe, expect, it } from "vitest";
import type { StoredExtraction } from "@/lib/store/extraction-types";
import { toInformationSuggestion } from "./view";

function extraction(overrides: Partial<StoredExtraction> = {}): StoredExtraction {
  return {
    tenantId: "t", id: "SIG-1-AI1", signalId: "SIG-1", createdAt: "2026-10-24T08:00:00.000Z", dataMode: "live",
    provider: "openai", model: "gpt-4.1-mini", promptVersion: "signal-extraction.v1", status: "completed", failure: null,
    fields: [
      { field: "purchaseOrder", value: "PO-77410", quote: "order PO-77410" },
      { field: "quantity", value: 1200, quote: "1200 yards" },
      { field: "unit", value: "yd", quote: "1200 yards" },
      { field: "lot", value: "L-9", quote: "lot L-9" },
    ],
    rejected: [{ field: "material", code: "not_in_source" }],
    comparison: [], latencyMs: 10, attempts: 1, inputTokens: null, outputTokens: null,
    ...overrides,
  } as StoredExtraction;
}

describe("toInformationSuggestion", () => {
  it("offers only kept, quote-backed values and names who read them", () => {
    const s = toInformationSuggestion(extraction());
    expect(s).toMatchObject({ by: "OpenAI (gpt-4.1-mini)", purchaseOrder: "PO-77410", material: null, quantity: { value: 1200, unit: "yd" }, delayDays: null });
    expect(s?.quotes.map((q) => q.label)).toEqual(["Purchase order", "Quantity", "Unit"]);
  });

  it("offers nothing for a failed extraction or one without usable values", () => {
    expect(toInformationSuggestion(extraction({ status: "invalid_output" }))).toBeNull();
    expect(toInformationSuggestion(extraction({ fields: [{ field: "lot", value: "L-9", quote: "lot L-9" }] }))).toBeNull();
    expect(toInformationSuggestion(null)).toBeNull();
  });
});
