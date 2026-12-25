import { Ban, CircleCheck, CircleDashed, Eye, Inbox, Play, SearchCheck, type LucideIcon } from "lucide-react";
import { StatusChip, StatusDot, type StatusTone } from "@/components/status/chip";
import type { CaseState } from "@/lib/domain";
import { lifecycleFlow, type FlowStepKey } from "@/lib/derive/lifecycle-flow";
import { cn } from "@/lib/utils";
import type { Hue } from "@/components/status/hue";

const ICON: Record<FlowStepKey, LucideIcon> = {
  intake: Inbox,
  investigating: SearchCheck,
  review: Eye,
  action: Play,
  verification: CircleDashed,
  closed: CircleCheck,
};

const HUE: Record<FlowStepKey, Hue> = {
  intake: "blue",
  investigating: "violet",
  review: "amber",
  action: "orange",
  verification: "teal",
  closed: "green",
};

function toneFor(count: number): StatusTone {
  return count === 0 ? "muted" : "moss";
}

/**
 * Where every case sits in the workflow, drawn as the connector line used across the product.
 * Counts come straight from the stage distribution; nothing is animated, because nothing here is "running".
 */
export function LifecycleFlow({ rows }: { rows: Array<{ state: CaseState; count: number }> }) {
  const { steps, blocked, total } = lifecycleFlow(rows);
  return (
    <section aria-labelledby="flow-title" className="overflow-hidden rounded-xl bg-card shadow-float">
      <div className="flex flex-wrap items-end justify-between gap-2 px-5 pt-4 pb-3">
        <div>
          <p className="text-xs text-text-tertiary">Investigation pipeline</p>
          <h2 id="flow-title" className="text-sm font-semibold">
            Where every case is right now
          </h2>
        </div>
        <p className="text-dense text-muted-foreground">
          <span className="text-foreground tabular-nums">{total}</span> {total === 1 ? "case" : "cases"}
        </p>
      </div>

      <ol className="grid grid-cols-2 gap-px border-t bg-border sm:grid-cols-3 lg:grid-cols-6" aria-label="Cases by workflow step">
        {steps.map((s) => (
          <li key={s.key} className="flex flex-col gap-2 bg-card px-5 py-4" title={`${s.label}: ${s.states.join(", ")}`}>
            <StatusDot tone={toneFor(s.count)} Icon={ICON[s.key]} size="md" hue={s.count > 0 ? HUE[s.key] : undefined} />
            <span className={cn("text-[1.625rem] leading-8 font-semibold tabular-nums", s.count === 0 && "text-text-tertiary")}>{s.count}</span>
            <span className="text-dense font-medium text-foreground">{s.label}</span>
          </li>
        ))}
      </ol>

      {blocked > 0 ? (
        <div className="flex items-center gap-2 border-t px-5 py-3">
          <StatusChip tone="bad" Icon={Ban} label={`${blocked} blocked`} className="text-foreground" />
          <span className="text-xs text-muted-foreground">outside the normal flow</span>
        </div>
      ) : null}
    </section>
  );
}
