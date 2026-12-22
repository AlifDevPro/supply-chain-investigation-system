"use client";

import { Info } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { STATUS_TONE_CLASS } from "@/components/status/chip";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export type MetricDefinition = {
  /** How the number is calculated. */
  formula: string;
  /** Where the underlying records come from. */
  source: string;
  /** Time window or snapshot semantics. */
  window: string;
};

/** Verified vs provisional share of a figure. Drawn from the same counts as the qualifier text. */
function SplitBar({ verified, provisional }: { verified: number; provisional: number }) {
  const total = verified + provisional;
  if (total === 0) return <div aria-hidden="true" className="h-1.5 rounded-full bg-muted" />;
  return (
    <div aria-hidden="true" className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted">
      {verified > 0 ? <span className="h-full rounded-full bg-linear-to-r from-primary to-primary/70" style={{ width: `${(verified / total) * 100}%` }} /> : null}
      {provisional > 0 ? (
        <span
          className="h-full rounded-full bg-[repeating-linear-gradient(135deg,var(--primary)_0_3px,transparent_3px_6px)] opacity-45"
          style={{ width: `${(provisional / total) * 100}%` }}
        />
      ) : null}
    </div>
  );
}

/**
 * KPI tile. A number is never shown without: a verification qualifier, its definition (formula, source,
 * window) and the time it was captured. The definition opens with a click or key press (not hover), so it
 * also works on touch screens.
 */
export function MetricCard({
  label,
  value,
  qualifier,
  definition,
  asOf,
  tone = "default",
  icon,
  split,
  className,
}: {
  label: string;
  value: number | string;
  /** e.g. "1 verified · 2 provisional". Required so a figure cannot imply certainty. */
  qualifier: string;
  definition: MetricDefinition;
  asOf: string;
  tone?: "default" | "attention";
  /** A rendered icon element (e.g. `<FolderSearch />`); elements, unlike components, can cross the server boundary. */
  icon?: React.ReactElement;
  /** When present, draws the verified/provisional split (solid vs hatched). */
  split?: { verified: number; provisional: number };
  className?: string;
}) {
  return (
    <Collapsible
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-2xl bg-card p-5 shadow-float",
        tone === "attention" && "bg-linear-to-br from-primary-subtle/80 to-card",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon ? (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-6 shrink-0 items-center justify-center rounded-full [&_svg]:size-3.5",
                STATUS_TONE_CLASS[tone === "attention" ? "good" : "moss"],
              )}
            >
              {icon}
            </span>
          ) : null}
          <h3 className="text-dense font-medium text-muted-foreground">{label}</h3>
        </div>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            aria-label={`How "${label}" is calculated`}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-text-tertiary hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
          >
            <Info aria-hidden="true" className="size-3.5" />
          </button>
        </CollapsibleTrigger>
      </div>
      {value === "not measured" ? (
        <p className="flex min-h-9 items-end text-lg leading-none font-medium text-muted-foreground">Not measured</p>
      ) : (
        <p className="font-serif text-[2.25rem] leading-none font-semibold text-foreground tabular-nums">{value}</p>
      )}
      {split ? <SplitBar {...split} /> : null}
      <p className="text-dense text-foreground/85">{qualifier}</p>
      <p className="mt-auto text-xs text-text-tertiary">
        As of <time dateTime={asOf}>{formatDateTime(asOf)}</time>
      </p>
      <CollapsibleContent className="space-y-1 rounded-xl bg-background p-3 text-xs text-foreground">
        <p>
          <span className="font-semibold">Formula: </span>
          {definition.formula}
        </p>
        <p>
          <span className="font-semibold">Source: </span>
          {definition.source}
        </p>
        <p>
          <span className="font-semibold">Window: </span>
          {definition.window}
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}
