"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { ListTree, PenLine, Search, Settings2, Users, Webhook, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/common/data-table";
import { SignalTraceSheet } from "@/components/activity/signal-trace";
import type { OperatorAvailability } from "@/components/investigation/operator-action";
import type { ActivityTone } from "@/components/integrations/activity-text";
import { LogoTile } from "@/components/integrations/logo-tile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AiPanelData } from "@/lib/ai/view";
import type { InvestigationEvent, SignalRecord } from "@/lib/domain";
import { formatDay, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FeedItem, FeedSource } from "./feed";

const TONE: Record<ActivityTone, { label: string; dot: string; text: string }> = {
  good: { label: "Done", dot: "bg-primary", text: "text-foreground" },
  wait: { label: "Needs your team", dot: "bg-status-stale", text: "text-foreground" },
  muted: { label: "No action needed", dot: "bg-muted-foreground/40", text: "text-muted-foreground" },
  bad: { label: "Problem", dot: "bg-status-conflicted/60", text: "text-foreground" },
};

const SOURCE_ICON: Record<Exclude<FeedSource["kind"], "provider">, LucideIcon> = {
  api: Webhook,
  manual: PenLine,
  team: Users,
  system: Settings2,
};

export function SourceCell({ source }: { source: FeedSource }) {
  const Icon = source.kind === "provider" ? null : SOURCE_ICON[source.kind];
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {source.kind === "provider" ? (
        <LogoTile src={source.logo} size="sm" className="size-8 rounded-lg" />
      ) : (
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted/60">
          {Icon ? <Icon className="size-4 text-muted-foreground" /> : null}
        </span>
      )}
      <span className="truncate text-dense font-medium">{source.name}</span>
    </span>
  );
}

function buildColumns(onDetails: (correlationId: string) => void): ColumnDef<FeedItem, unknown>[] {
  return [
    {
      id: "time",
      header: "When",
      accessorFn: (r) => Date.parse(r.at),
      sortingFn: "basic",
      cell: ({ row }) => (
        <time dateTime={row.original.at} className="text-xs whitespace-nowrap">
          <span className="block text-foreground">{formatTime(row.original.at)}</span>
          <span className="block text-text-tertiary">{formatDay(row.original.at)}</span>
        </time>
      ),
    },
    {
      id: "source",
      header: "Source",
      accessorFn: (r) => r.source.name,
      cell: ({ row }) => <SourceCell source={row.original.source} />,
    },
    {
      id: "message",
      header: "Message or update",
      accessorFn: (r) => r.title,
      cell: ({ row }) => (
        <div className="max-w-[22rem] min-w-[12rem]">
          <p className="truncate text-dense font-medium text-foreground" title={row.original.title}>
            {row.original.title}
          </p>
          {row.original.kind ? <p className="text-xs text-muted-foreground">{row.original.kind}</p> : null}
        </div>
      ),
    },
    {
      id: "happened",
      header: "What happened",
      accessorFn: (r) => r.tone,
      cell: ({ row }) => {
        const tone = TONE[row.original.tone];
        return (
          <div className="flex max-w-[26rem] min-w-[14rem] items-start gap-2">
            <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", tone.dot)} />
            <p className={cn("text-dense", tone.text)}>
              {row.original.tone === "bad" ? (
                <span className="mr-1.5 rounded-md bg-status-conflicted-bg/70 px-1.5 py-0.5 text-xs font-medium text-foreground/80">{tone.label}</span>
              ) : (
                <span className="sr-only">{tone.label}: </span>
              )}
              {row.original.text}
            </p>
          </div>
        );
      },
    },
    {
      id: "case",
      header: "Case",
      accessorFn: (r) => r.caseId ?? "",
      cell: ({ row }) => {
        const { link, caseId } = row.original;
        const target = link ?? (caseId ? { href: `/investigations/${encodeURIComponent(caseId)}`, label: caseId } : null);
        return target ? (
          <Link href={target.href} className="text-dense font-medium whitespace-nowrap text-primary underline-offset-2 hover:underline">
            {target.label}
          </Link>
        ) : (
          <span className="text-xs text-text-tertiary">None</span>
        );
      },
    },
    {
      id: "details",
      header: () => <span className="sr-only">Details</span>,
      enableSorting: false,
      cell: ({ row }) =>
        row.original.correlationId && row.original.steps > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => onDetails(row.original.correlationId!)}
            aria-label={`Show steps for ${row.original.title}`}
          >
            <ListTree aria-hidden="true" />
            Steps
          </Button>
        ) : null,
    },
  ];
}

type ToneFilter = ActivityTone | "all";

/**
 * Live Activity in plain language: one row per received message (where it came from, what it was, what became of
 * it) and per update not tied to a message. "Steps" opens the recorded processing trace behind a row.
 */
export function ActivityFeed({
  items,
  events,
  signals,
  operator,
  ai = null,
}: {
  items: FeedItem[];
  events: readonly InvestigationEvent[];
  signals: readonly SignalRecord[];
  operator?: OperatorAvailability;
  ai?: AiPanelData | null;
}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<string>("all");
  const [tone, setTone] = useState<ToneFilter>("all");
  const [traceFor, setTraceFor] = useState<string | null>(null);
  const columns = useMemo(() => buildColumns(setTraceFor), []);
  const sources = useMemo(() => [...new Set(items.map((i) => i.source.name))].sort(), [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (source === "all" || i.source.name === source) &&
        (tone === "all" || i.tone === tone) &&
        (!q || [i.title, i.text, i.source.name, i.caseId ?? "", i.kind ?? ""].some((v) => v.toLowerCase().includes(q))),
    );
  }, [items, query, source, tone]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search subject, source or case"
            aria-label="Search activity"
            className="h-8 pl-8 text-dense"
          />
        </div>
        <Select value={source} onValueChange={setSource}>
          <SelectTrigger size="sm" aria-label="Filter by source" className="w-44 text-dense">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All sources</SelectItem>
            {sources.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={tone} onValueChange={(v) => setTone(v as ToneFilter)}>
          <SelectTrigger size="sm" aria-label="Filter by result" className="w-48 text-dense">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All results</SelectItem>
            {(Object.keys(TONE) as ActivityTone[]).map((t) => (
              <SelectItem key={t} value={t}>
                {TONE[t].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="ml-auto text-xs text-muted-foreground" aria-live="polite">
          {shown.length === items.length ? `${items.length} items` : `${shown.length} of ${items.length} items`}
        </p>
      </div>
      <DataTable
        data={shown}
        columns={columns}
        caption="Activity"
        getRowId={(r) => r.id}
        showDensityToggle={false}
        initialSorting={[{ id: "time", desc: true }]}
        pageSize={15}
        emptyMessage="Nothing matches these filters."
      />
      <SignalTraceSheet correlationId={traceFor} events={events} signals={signals} onClose={() => setTraceFor(null)} operator={operator} ai={ai} />
    </div>
  );
}
