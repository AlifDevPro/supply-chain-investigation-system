import { CASE_STATE_CONFIG } from "@/components/status/case-state-badge";
import { StatusDot } from "@/components/status/chip";
import type { CaseState } from "@/lib/domain";
import { cn } from "@/lib/utils";

/**
 * Case count by lifecycle state. A segmented bar gives the shape at a glance (decorative); the list
 * beneath carries the exact label, count and share, so nothing depends on color or on seeing the bar.
 * Plain CSS, no chart dependency.
 */
const SEGMENT = ["bg-linear-to-r from-primary to-primary/80", "bg-primary/65", "bg-primary/45", "bg-primary/30", "bg-border-strong", "bg-muted-foreground/35", "bg-border"];

export function StageDistribution({ rows }: { rows: Array<{ state: CaseState; count: number }> }) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  if (total === 0) return null;
  return (
    <div className="space-y-4">
      <div aria-hidden="true" className="flex h-2.5 w-full gap-1">
        {rows.map((r, i) => (
          <span key={r.state} className={cn("h-full rounded-full", SEGMENT[i % SEGMENT.length])} style={{ width: `${(r.count / total) * 100}%` }} />
        ))}
      </div>
      <ul className="space-y-2" aria-label="Cases by lifecycle state">
        {rows.map((r, i) => {
          const { label, Icon, tone } = CASE_STATE_CONFIG[r.state];
          return (
            <li key={r.state} className="flex items-center gap-2 text-dense">
              <span aria-hidden="true" className={cn("h-2.5 w-1 shrink-0 rounded-full", SEGMENT[i % SEGMENT.length])} />
              <StatusDot tone={tone} Icon={Icon} />
              <span className="flex-1 text-foreground">{label}</span>
              <span className="font-mono tabular-nums">{r.count}</span>
              <span className="w-10 text-right font-mono text-xs text-muted-foreground tabular-nums">
                {Math.round((r.count / total) * 100)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
