"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SourceExcerptDrawer, SOURCE_TYPE_LABEL } from "@/components/investigation/source-excerpt-drawer";
import { CLAIM_STATE_CONFIG, ClaimStateBadge } from "@/components/status/claim-state-badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ClaimState, EvidenceItem } from "@/lib/domain";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Investigations shown at once; the rest appear with "Show more". */
const GROUPS_PER_PAGE = 8;

function matches(e: EvidenceItem, q: string): boolean {
  if (!q) return true;
  return [e.title, e.excerpt, e.sourceRecordId, e.sourceSystem].some((v) => v.toLowerCase().includes(q));
}

/**
 * Evidence from the latest run of each investigation, grouped by investigation. Each row is one source in plain
 * words with its verification status; opening it shows the excerpt and, folded away, the record details.
 */
export function EvidenceExplorer({ evidence, caseTitles = {} }: { evidence: EvidenceItem[]; caseTitles?: Record<string, string> }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ClaimState | "all">("all");
  const [source, setSource] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(GROUPS_PER_PAGE);

  const counts = useMemo(() => {
    const out = new Map<ClaimState, number>();
    for (const e of evidence) out.set(e.verificationStatus, (out.get(e.verificationStatus) ?? 0) + 1);
    return out;
  }, [evidence]);
  const sources = useMemo(() => [...new Set(evidence.map((e) => e.sourceType))], [evidence]);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byCase = new Map<string, EvidenceItem[]>();
    for (const e of evidence) {
      if ((status !== "all" && e.verificationStatus !== status) || (source !== "all" && e.sourceType !== source) || !matches(e, q)) continue;
      byCase.set(e.caseId, [...(byCase.get(e.caseId) ?? []), e]);
    }
    return [...byCase.entries()];
  }, [evidence, query, status, source]);
  const open = evidence.find((e) => e.id === openId) ?? null;
  const filtering = query !== "" || status !== "all" || source !== "all";

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Sources by status" className="flex flex-wrap gap-2">
        {[...counts.entries()].map(([state, n]) => {
          const active = status === state;
          return (
            <button
              key={state}
              type="button"
              aria-pressed={active}
              aria-label={`${CLAIM_STATE_CONFIG[state].label}: ${n} source${n === 1 ? "" : "s"}`}
              onClick={() => setStatus(active ? "all" : state)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-dense transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                active ? "border-primary bg-primary-subtle text-foreground" : "border-border bg-card hover:bg-muted/60",
              )}
            >
              {CLAIM_STATE_CONFIG[state].label}
              <span className="num text-muted-foreground">{n}</span>
            </button>
          );
        })}
      </div>

      <div role="search" aria-label="Filter sources" className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search sources"
          aria-label="Search sources"
          className="h-8 w-full max-w-72 text-dense"
        />
        <Select value={source} onValueChange={setSource}>
          <SelectTrigger size="sm" className="w-48 text-dense" aria-label="Filter by kind of source">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All kinds of source</SelectItem>
            {sources.map((s) => (
              <SelectItem key={s} value={s}>
                {SOURCE_TYPE_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtering ? (
          <button
            type="button"
            className="rounded-sm px-2 py-1 text-dense text-primary underline-offset-2 hover:underline"
            onClick={() => {
              setQuery("");
              setStatus("all");
              setSource("all");
            }}
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {groups.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-dense text-muted-foreground">No sources match these filters.</p>
      ) : (
        <div className="space-y-4">
          {groups.slice(0, limit).map(([caseId, items]) => (
            <section key={caseId} aria-labelledby={`ev-${caseId}`} className="rounded-2xl bg-card shadow-float">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/70 px-5 py-3">
                <h2 id={`ev-${caseId}`} className="text-base font-semibold">
                  <Link href={`/investigations/${caseId}`} className="underline-offset-2 hover:text-primary hover:underline">
                    {caseTitles[caseId] ?? `Investigation ${caseId}`}
                  </Link>
                </h2>
                <span className="text-xs text-muted-foreground">
                  {items.length} source{items.length === 1 ? "" : "s"}
                </span>
              </div>
              <ul className="divide-y divide-border/70" aria-label={`Sources for ${caseTitles[caseId] ?? caseId}`}>
                {items.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(e.id)}
                      aria-label={`Open source: ${e.title}`}
                      className="grid w-full gap-1 px-5 py-3 text-left hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                    >
                      <span className="min-w-0">
                        <span className="block text-dense font-medium text-foreground">{e.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{e.excerpt}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {SOURCE_TYPE_LABEL[e.sourceType]} · {e.sourceSystem} · <time dateTime={e.observedAt}>{formatDateTime(e.observedAt)}</time>
                        </span>
                      </span>
                      <ClaimStateBadge state={e.verificationStatus} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {groups.length > limit ? (
            <div className="flex justify-center">
              <button type="button" onClick={() => setLimit((n) => n + GROUPS_PER_PAGE)} className="rounded-md border bg-card px-3 py-1.5 text-dense font-medium hover:bg-muted/60">
                Show more investigations ({groups.length - limit} more)
              </button>
            </div>
          ) : null}
        </div>
      )}
      <SourceExcerptDrawer evidence={open} onClose={() => setOpenId(null)} detailed />
    </div>
  );
}
