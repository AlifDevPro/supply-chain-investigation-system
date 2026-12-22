import type { Dataset } from "@/lib/assistant/types";
import { cn } from "@/lib/utils";
import { formatCell } from "./format";

/** A tool dataset as a table. Missing values are written out, never blank. */
export function DatasetTable({ dataset, className }: { dataset: Dataset; className?: string }) {
  if (dataset.rows.length === 0) {
    return (
      <p className={cn("rounded-xl border border-dashed px-4 py-3 text-dense text-muted-foreground", className)}>
        {dataset.title}: no matching records.
      </p>
    );
  }
  return (
    <div className={cn("overflow-x-auto rounded-xl border bg-card", className)}>
      <table className="w-full text-left text-dense">
        <caption className="border-b px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">
          {dataset.title}
          {dataset.truncated ? ` · first ${dataset.rows.length} rows` : ` · ${dataset.rows.length} ${dataset.rows.length === 1 ? "row" : "rows"}`}
        </caption>
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            {dataset.columns.map((c) => (
              <th key={c.key} scope="col" className={cn("px-4 py-2 font-medium whitespace-nowrap", c.kind === "number" && "text-right")}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataset.rows.map((row, i) => (
            <tr key={i} className="border-b last:border-0">
              {dataset.columns.map((c) => {
                const value = row[c.key] ?? null;
                return (
                  <td
                    key={c.key}
                    className={cn(
                      "px-4 py-2 align-top",
                      c.kind === "number" && "text-right font-mono tabular-nums",
                      value === null && "text-text-tertiary italic",
                    )}
                  >
                    {formatCell(value, c.kind)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
