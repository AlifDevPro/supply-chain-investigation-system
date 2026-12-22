import { Ban, CircleCheck, CircleDashed, Eye, Inbox, Play, SearchCheck, type LucideIcon } from "lucide-react";
import { StatusChip, StatusDot, type StatusTone } from "@/components/status/chip";
import type { CaseState } from "@/lib/domain";
import { lifecycleFlow, type FlowStepKey } from "@/lib/derive/lifecycle-flow";
import { cn } from "@/lib/utils";

const ICON: Record<FlowStepKey, LucideIcon> = {
  intake: Inbox,
  investigating: SearchCheck,
  review: Eye,
  action: Play,
  verification: CircleDashed,
  closed: CircleCheck,
};

/* Decorative specks behind the flow: [left %, top %]. */
const SPECKS: Array<[number, number]> = [
  [6, 18], [22, 80], [38, 12], [57, 86], [71, 16], [88, 74], [95, 28],
];

function toneFor(key: FlowStepKey, count: number): StatusTone {
  if (count === 0) return "muted";
  return key === "review" ? "good" : "moss";
}

/**
 * Where every case sits in the workflow, drawn as the connector line used across the product.
 * Counts come straight from the stage distribution; nothing is animated, because nothing here is "running".
 */
export function LifecycleFlow({ rows, source }: { rows: Array<{ state: CaseState; count: number }>; source: string }) {
  const { steps, blocked, total } = lifecycleFlow(rows);
  return (
    <section aria-labelledby="flow-title" className="relative overflow-hidden rounded-[24px] bg-card px-5 pt-5 pb-6 shadow-float sm:px-7">
      <div aria-hidden="true">
        <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_-10%,var(--primary-subtle),transparent_60%)]" />
        {SPECKS.map(([x, y]) => (
          <span key={`${x}-${y}`} className="absolute size-1 rounded-full bg-primary/30" style={{ left: `${x}%`, top: `${y}%` }} />
        ))}
      </div>

      <div className="relative flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs font-medium tracking-wide text-text-tertiary uppercase">Investigation pipeline</p>
          <h2 id="flow-title" className="mt-1 font-serif text-xl font-semibold">
            Where every case is right now
          </h2>
        </div>
        <p className="text-dense text-muted-foreground">
          <span className="font-mono text-foreground tabular-nums">{total}</span> cases · {source}
        </p>
      </div>

      <div className="relative mt-7">
        <span aria-hidden="true" className="absolute top-8 right-[8%] left-[8%] hidden h-px bg-linear-to-r from-border-strong/40 via-border-strong to-border-strong/40 lg:block" />
        <ol className="relative grid grid-cols-3 gap-x-3 gap-y-6 lg:grid-cols-6" aria-label="Cases by workflow step">
          {steps.map((s) => (
            <li key={s.key} className="flex flex-col items-center text-center" title={`${s.label}: ${s.states.join(", ")}`}>
              <span aria-hidden="true" className="relative flex size-16 items-center justify-center">
                <span className={cn("absolute inset-0 rounded-full border bg-card", s.count > 0 ? "border-primary/25" : "border-border")} />
                <span className={cn("absolute inset-2 rounded-full border", s.count > 0 ? "border-primary/15" : "border-border/60")} />
                <StatusDot tone={toneFor(s.key, s.count)} Icon={ICON[s.key]} size="lg" className="relative shadow-float" />
              </span>
              <span className={cn("mt-2.5 font-serif text-2xl leading-none font-semibold tabular-nums", s.count === 0 && "text-text-tertiary")}>
                {s.count}
              </span>
              <span className="mt-1 text-dense text-muted-foreground">{s.label}</span>
            </li>
          ))}
        </ol>
      </div>

      {blocked > 0 ? (
        <div className="relative mt-6 flex justify-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-card py-1 pr-3 pl-1 shadow-float">
            <StatusChip tone="bad" Icon={Ban} label={`${blocked} blocked`} className="text-foreground" />
            <span className="text-xs text-muted-foreground">outside the normal flow</span>
          </span>
        </div>
      ) : null}
    </section>
  );
}
