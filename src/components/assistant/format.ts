import type { Cell, DatasetColumn } from "@/lib/assistant/types";
import { formatDateTime, formatDay, humanize } from "@/lib/format";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Display text for one cell. `null` means the record had no value, which is shown rather than hidden. */
export function formatCell(value: Cell, kind: DatasetColumn["kind"]): string {
  if (value === null) return "missing";
  if (typeof value === "number") return formatNumber(value);
  if (kind === "date" && !Number.isNaN(Date.parse(value))) return DATE_ONLY.test(value) ? formatDay(value) : formatDateTime(value);
  if (kind === "status") return humanize(value);
  return value;
}

/** Short label for a chart axis tick. */
export function axisLabel(value: Cell, kind: DatasetColumn["kind"]): string {
  if (value === null) return "missing";
  if (kind === "date" && typeof value === "string" && !Number.isNaN(Date.parse(value))) return formatDay(value);
  return formatCell(value, kind);
}
