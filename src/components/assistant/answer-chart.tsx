import type { ChartSpec, Dataset } from "@/lib/assistant/types";
import { cn } from "@/lib/utils";
import { axisLabel, formatNumber } from "./format";

const VERTICAL_MAX = 8;

type Point = { key: string; label: string; value: number };

function pointsOf(dataset: Dataset, spec: ChartSpec): { points: Point[]; skipped: number } {
  const xCol = dataset.columns.find((c) => c.key === spec.x);
  const points: Point[] = [];
  let skipped = 0;
  dataset.rows.forEach((row, i) => {
    const y = row[spec.y];
    if (typeof y !== "number") {
      skipped += 1;
      return;
    }
    points.push({ key: `${i}`, label: axisLabel(row[spec.x] ?? null, xCol?.kind ?? "text"), value: y });
  });
  return { points, skipped };
}

function Columns({ points, max }: { points: Point[]; max: number }) {
  return (
    <ul aria-hidden="true" className="flex h-44 items-end gap-2 sm:gap-3">
      {points.map((p) => (
        <li key={p.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{formatNumber(p.value)}</span>
          <span
            className="w-full max-w-14 rounded-t-md bg-linear-to-t from-primary/45 to-primary"
            style={{ height: `${Math.max(4, (Math.max(0, p.value) / max) * 120)}px` }}
          />
          <span className="w-full truncate text-center text-xs text-muted-foreground" title={p.label}>
            {p.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Rows({ points, max }: { points: Point[]; max: number }) {
  return (
    <ul aria-hidden="true" className="space-y-2">
      {points.map((p) => (
        <li key={p.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 text-xs">
          <span className="truncate text-muted-foreground" title={p.label}>
            {p.label}
          </span>
          <span className="h-2 rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-linear-to-r from-primary/45 to-primary"
              style={{ width: `${Math.max(2, (Math.max(0, p.value) / max) * 100)}%` }}
            />
          </span>
          <span className="font-mono tabular-nums">{formatNumber(p.value)}</span>
        </li>
      ))}
    </ul>
  );
}

function Line({ points, max }: { points: Point[]; max: number }) {
  const min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const step = points.length > 1 ? 100 / (points.length - 1) : 0;
  const coords = points.map((p, i) => `${(i * step).toFixed(2)},${(100 - ((p.value - min) / span) * 100).toFixed(2)}`);
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <div aria-hidden="true" className="space-y-1.5">
      <div className="flex gap-2">
        <div className="flex w-12 shrink-0 flex-col justify-between text-right font-mono text-xs text-muted-foreground tabular-nums">
          <span>{formatNumber(max)}</span>
          <span>{formatNumber(min)}</span>
        </div>
        <svg viewBox="-2 -4 104 108" preserveAspectRatio="none" className="h-40 w-full overflow-visible rounded-md bg-muted/40">
          <polyline
            points={coords.join(" ")}
            fill="none"
            stroke="var(--primary)"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {coords.map((c, i) => {
            const [x, y] = c.split(",");
            return <circle key={points[i]?.key} cx={x} cy={y} r={1.4} fill="var(--primary)" />;
          })}
        </svg>
      </div>
      <div className="ml-14 flex justify-between text-xs text-muted-foreground">
        <span>{first?.label}</span>
        {points.length > 1 ? <span>{last?.label}</span> : null}
      </div>
    </div>
  );
}

/**
 * Chart of one tool dataset. Values come only from dataset rows; the model chose the columns. The visual is hidden
 * from assistive technology, and the description lists every plotted value instead.
 */
export function AnswerChart({ dataset, spec, className }: { dataset: Dataset; spec: ChartSpec; className?: string }) {
  const { points, skipped } = pointsOf(dataset, spec);
  const xLabel = dataset.columns.find((c) => c.key === spec.x)?.label ?? spec.x;
  const yLabel = dataset.columns.find((c) => c.key === spec.y)?.label ?? spec.y;
  if (points.length === 0) {
    return <p className="text-dense text-muted-foreground">No numeric values to chart.</p>;
  }
  const max = Math.max(1, ...points.map((p) => p.value));
  const caption = `${yLabel} by ${xLabel.toLowerCase()}`;
  return (
    <figure className={cn("rounded-xl border bg-muted/50 p-4", className)}>
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-foreground">{caption}</span>
        {dataset.title.toLowerCase() === caption.toLowerCase() ? null : <span className="text-muted-foreground">{dataset.title}</span>}
      </figcaption>
      {spec.type === "line" ? (
        <Line points={points} max={max} />
      ) : points.length <= VERTICAL_MAX ? (
        <Columns points={points} max={max} />
      ) : (
        <Rows points={points} max={max} />
      )}
      <p className="sr-only">
        {spec.type === "line" ? "Line chart" : "Bar chart"} of {yLabel} by {xLabel}:{" "}
        {points.map((p) => `${p.label} ${formatNumber(p.value)}`).join("; ")}.
      </p>
      {skipped > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {skipped} {skipped === 1 ? "row has" : "rows have"} no {yLabel.toLowerCase()} value and {skipped === 1 ? "is" : "are"} not plotted.
        </p>
      ) : null}
    </figure>
  );
}
