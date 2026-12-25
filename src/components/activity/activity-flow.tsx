"use client";

import { CircleMinus, CopyCheck, FolderSearch, Hourglass, PenLine, Settings2, ShieldAlert, Users, Webhook, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogoTile } from "@/components/integrations/logo-tile";
import { HUE_TILE } from "@/components/status/hue";
import { cn } from "@/lib/utils";
import { FLOW_OUTCOMES, type ActivityFlowModel, type FlowOutcome, type FlowStep } from "./flow";
import type { FeedSource } from "./feed";

const PHASE_MS = 700;
const ACTIVE = "ring-2 ring-foreground";

const OUTCOME: Record<FlowOutcome, { label: string; Icon: LucideIcon; href: string | null; icon: string }> = {
  investigation: { label: "Investigations", Icon: FolderSearch, href: "/investigations", icon: HUE_TILE.blue },
  review: { label: "Review queue", Icon: Hourglass, href: "/review", icon: HUE_TILE.amber },
  no_action: { label: "No action needed", Icon: CircleMinus, href: null, icon: "bg-muted text-muted-foreground" },
  duplicate: { label: "Duplicates", Icon: CopyCheck, href: null, icon: "bg-muted text-muted-foreground" },
  rejected: { label: "Rejected", Icon: ShieldAlert, href: null, icon: HUE_TILE.rose },
};

type Phase = "source" | "checks" | "outcome";

const SOURCE_ICON: Record<Exclude<FeedSource["kind"], "provider">, LucideIcon> = {
  api: Webhook,
  manual: PenLine,
  team: Users,
  system: Settings2,
};

const CARD = "flex h-12 w-full items-center gap-2.5 rounded-xl bg-card px-3 shadow-float transition-shadow duration-300";

/** Same card for every account and every outcome: one icon and one name. */
function FlowCard({ source, label, icon, active }: { source?: FeedSource; label: string; icon?: { Icon: LucideIcon; className: string }; active: boolean }) {
  const Fallback = source && source.kind !== "provider" ? SOURCE_ICON[source.kind] : null;
  return (
    <span className={cn(CARD, active && ACTIVE)} title={label}>
      {source?.kind === "provider" ? (
        <LogoTile src={source.logo} size="sm" className="size-8 rounded-lg" />
      ) : icon ? (
        <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", icon.className)}>
          <icon.Icon className="size-4" />
        </span>
      ) : (
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted/60">
          {Fallback ? <Fallback className="size-4 text-muted-foreground" /> : null}
        </span>
      )}
      <span className="min-w-0 truncate text-dense font-medium">{label}</span>
    </span>
  );
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** y (0–100) of item i of n in a `justify-around` column: centres sit at (i + ½)/n regardless of item height. */
const lane = (i: number, n: number) => (100 * (i + 0.5)) / n;

function Connectors({ ys, from, active, counts }: { ys: number[]; from: "left" | "right"; active: number | null; counts: number[] }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="hidden h-full w-full overflow-visible md:block">
      {ys.map((y, i) => {
        const d = from === "left" ? `M0 ${y} C55 ${y}, 45 50, 100 50` : `M0 50 C55 50, 45 ${y}, 100 ${y}`;
        const on = active === i;
        return (
          <g key={i} className={cn(on && "flow-line")}>
            <path
              d={d}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth={on ? 2 : 1.25}
              strokeDasharray={counts[i] === 0 && !on ? "2 4" : undefined}
              className={cn("transition-colors duration-300", on ? "stroke-foreground" : counts[i] === 0 ? "stroke-border" : "stroke-muted-foreground/35")}
            />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Where recorded signals came from and where each ended up. Counts are recorded totals.
 * A path lights up only when a signal that was not on the page a moment ago appears in the recorded data.
 * Nothing here invents progress: the highlight follows the source, checks and outcome already stored for that signal.
 */
export function ActivityFlow({ model, watching = true }: { model: ActivityFlowModel; watching?: boolean }) {
  const { sources, outcomes, signals } = model;
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<FlowStep[]>([]);
  const [phase, setPhase] = useState<Phase | null>(null);

  useEffect(() => {
    const ids = new Set(signals.map((s) => s.signalId));
    if (seen.current === null) {
      seen.current = ids;
      return;
    }
    const fresh = signals.filter((s) => !seen.current!.has(s.signalId));
    seen.current = ids;
    if (fresh.length === 0) return;
    const t = setTimeout(() => setQueue((q) => [...q, ...fresh]), 0);
    return () => clearTimeout(t);
  }, [signals]);

  const current = queue[0] ?? null;

  useEffect(() => {
    if (!current) return;
    if (prefersReducedMotion()) {
      const show = setTimeout(() => setPhase("outcome"), 0);
      const done = setTimeout(() => setQueue((q) => q.slice(1)), PHASE_MS);
      return () => {
        clearTimeout(show);
        clearTimeout(done);
      };
    }
    const toSource = setTimeout(() => setPhase("source"), 0);
    const toChecks = setTimeout(() => setPhase("checks"), PHASE_MS);
    const toOutcome = setTimeout(() => setPhase("outcome"), PHASE_MS * 2);
    const done = setTimeout(() => setQueue((q) => q.slice(1)), PHASE_MS * 3);
    return () => {
      clearTimeout(toSource);
      clearTimeout(toChecks);
      clearTimeout(toOutcome);
      clearTimeout(done);
    };
  }, [current]);

  const showing = current ? phase : null;
  const sourceIndex = current ? sources.findIndex((s) => s.key === current.sourceKey) : -1;
  const outcomeIndex = current ? FLOW_OUTCOMES.indexOf(current.outcome) : -1;
  const activeSource = showing === "source" && sourceIndex >= 0 ? sourceIndex : null;
  const activeOutcome = showing === "outcome" && outcomeIndex >= 0 ? outcomeIndex : null;
  const sourceYs = sources.map((_, i) => lane(i, sources.length));
  const outcomeYs = FLOW_OUTCOMES.map((_, i) => lane(i, FLOW_OUTCOMES.length));

  const rows = Math.max(sources.length, FLOW_OUTCOMES.length, 1);

  return (
    <section aria-label="Signal flow" className="rounded-2xl bg-muted/40 p-5">
      <div
        className="grid gap-3 md:grid-cols-[minmax(0,18rem)_minmax(1.5rem,1fr)_minmax(0,9rem)_minmax(1.5rem,1fr)_minmax(0,13rem)] md:gap-0"
        style={{ minHeight: `${Math.max(20, rows * 3.5)}rem` }}
      >
        <ul aria-label="Accounts" className="flex flex-col gap-2 md:justify-around md:gap-0">
          {sources.map((s, i) => (
            <li key={s.key}>
              <FlowCard source={s.source} label={s.source.name} active={activeSource === i} />
            </li>
          ))}
        </ul>

        <Connectors ys={sourceYs} from="left" active={activeSource} counts={sources.map((s) => s.count)} />

        <div className="flex items-center">
          <FlowCard label="Platform" icon={{ Icon: Settings2, className: "bg-muted text-muted-foreground" }} active={showing === "checks"} />
        </div>

        <Connectors ys={outcomeYs} from="right" active={activeOutcome} counts={FLOW_OUTCOMES.map((o) => outcomes[o])} />

        <ul aria-label="Where signals ended up" className="flex flex-col gap-2 md:justify-around md:gap-0">
          {FLOW_OUTCOMES.map((o, i) => {
            const { label, Icon, href, icon } = OUTCOME[o];
            const card = <FlowCard label={label} icon={{ Icon, className: icon }} active={activeOutcome === i} />;
            return (
              <li key={o}>
                {href ? (
                  <Link href={href} className="block rounded-xl hover:opacity-90">
                    {card}
                  </Link>
                ) : (
                  card
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <p aria-live="polite" className="sr-only">
        {current
          ? `New signal from ${current.sourceKey} to ${OUTCOME[current.outcome].label}.`
          : watching
            ? ""
            : "Could not check for new signals."}
      </p>
    </section>
  );
}
