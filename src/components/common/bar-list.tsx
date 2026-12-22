import { cn } from "@/lib/utils";

const SEGMENT = [
  "bg-linear-to-r from-primary to-primary/80",
  "bg-primary/65",
  "bg-primary/40",
  "bg-primary/25",
  "bg-border-strong",
  "bg-muted-foreground/40",
  "bg-border",
];

/** Accessible bar list: the decorative bars are hidden from AT; the list carries labels and counts. */
export function BarList({
  rows,
  label,
}: {
  rows: Array<{ key: string; label: string; count: number }>;
  label: string;
}) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  if (total === 0) {
    return <p className="text-dense text-text-tertiary">No values in this window.</p>;
  }
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="space-y-2.5" aria-label={label}>
      {rows.map((r, i) => (
        <li key={r.key} className="space-y-1">
          <div className="flex items-center gap-2 text-dense">
            <span className="flex-1 text-foreground">{r.label}</span>
            <span className="font-mono tabular-nums">{r.count}</span>
            <span className="w-10 text-right font-mono text-xs text-muted-foreground tabular-nums">
              {Math.round((r.count / total) * 100)}%
            </span>
          </div>
          <div aria-hidden="true" className="h-1.5 rounded-full bg-muted">
            <span
              className={cn("block h-full rounded-full", SEGMENT[i % SEGMENT.length])}
              style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
