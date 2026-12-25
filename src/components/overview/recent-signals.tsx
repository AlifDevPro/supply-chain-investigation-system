"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/states/state-views";
import { ProcessingStatusBadge, RevisionBadge } from "@/components/status/processing-status-badge";
import { TriageOutcomeBadge } from "@/components/status/triage-outcome-badge";
import type { SignalRecord, TriageOutcome } from "@/lib/domain";
import { formatDateTime, formatShortDateTime, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

type View = "all" | "held";

/** One chip per signal: the handling outcome, or the triage outcome once a triaged signal was routed. */
function HandlingBadge({ signal }: { signal: SignalRecord }) {
  if (signal.dedupeStatus === "revision") return <RevisionBadge dedupe="revision" />;
  if (signal.processingStatus === "triaged" && signal.triageOutcome) return <TriageOutcomeBadge outcome={signal.triageOutcome} />;
  return <ProcessingStatusBadge status={signal.processingStatus} />;
}

const HELD_REASON: Record<TriageOutcome, string> = {
  irrelevant: "Irrelevant",
  relevant: "Relevant",
  uncertain: "Uncertain",
  related_existing: "Related to open case",
  high_impact: "High impact",
};

/** Short supporting text next to the chip: which signal it repeats, or why it is held. */
function handlingDetail(signal: SignalRecord): { text: string; mono: boolean } | null {
  if (signal.duplicateOf) return { text: `of ${signal.duplicateOf}`, mono: true };
  if (signal.revisionOf) return { text: `revises ${signal.revisionOf}`, mono: true };
  if (signal.processingStatus === "held_for_review" && signal.triageOutcome) return { text: HELD_REASON[signal.triageOutcome], mono: false };
  return null;
}

/**
 * Recent signals with how each was handled. "Held for review" lists signals a human must look at; rejected
 * and duplicate submissions stay visible in "All" so nothing disappears silently.
 */
export function RecentSignals({ signals }: { signals: SignalRecord[] }) {
  const [view, setView] = useState<View>("all");
  if (signals.length === 0) {
    return <EmptyState title="No signals received">No operational signals are recorded in this view.</EmptyState>;
  }
  const held = signals.filter((s) => s.processingStatus === "held_for_review");
  const shown = view === "held" ? held : signals;

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Filter recent signals" className="flex gap-1.5">
        {(
          [
            ["all", `All (${signals.length})`],
            ["held", `Held for review (${held.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={cn(
              "h-7 rounded-full px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              view === key ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl bg-background p-3 text-dense text-muted-foreground">No recent signals are held for review.</p>
      ) : (
        <ul className="divide-y">
          {shown.map((s) => {
            const title = s.label ?? "Rejected submission (no content stored)";
            const detail = handlingDetail(s);
            return (
              <li key={s.id} data-signal-id={s.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 space-y-1.5">
                  {s.caseId ? (
                    <Link
                      href={`/investigations/${s.caseId}`}
                      title={`${s.id}: open ${s.caseId}`}
                      className="line-clamp-2 text-sm font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                    >
                      {title}
                    </Link>
                  ) : (
                    <p title={s.id} className={cn("line-clamp-2 text-sm font-medium", s.label ? "text-foreground" : "text-muted-foreground")}>
                      {title}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <HandlingBadge signal={s} />
                    {detail ? <span className={cn(detail.mono && "font-mono")}>{detail.text}</span> : null}
                  </div>
                  <p className="text-xs text-text-tertiary">
                    <span>{s.sourceType ? humanize(s.sourceType) : "Source unknown"}</span>
                    {" · "}
                    <time dateTime={s.receivedAt} title={formatDateTime(s.receivedAt)}>
                      {formatShortDateTime(s.receivedAt)}
                    </time>
                  </p>
                </div>
                {s.caseId ? (
                  <Link
                    href={`/investigations/${s.caseId}`}
                    aria-label={`Open ${s.caseId}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-1 font-mono text-xs font-medium text-foreground hover:bg-accent"
                  >
                    {s.caseId}
                    <ArrowRight aria-hidden="true" className="size-3" />
                  </Link>
                ) : (
                  <span className="shrink-0 px-2 py-1 text-xs text-text-tertiary">No case</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
