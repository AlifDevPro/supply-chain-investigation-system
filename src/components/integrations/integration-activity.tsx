"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cable, KeyRound, Webhook } from "lucide-react";
import { fetchIntegrationActivity, type IntegrationActivitySnapshot } from "@/app/(workspace)/integrations/actions";
import { Panel } from "@/components/common/panel";
import { formatDateTime } from "@/lib/format";
import { providerById } from "@/lib/integrations/providers/registry";
import { cn } from "@/lib/utils";
import { describeActivity, type ActivityTone } from "./activity-text";
import type { IntegrationsViewData } from "./types";
import { useLiveUpdates } from "@/components/shell/live-updates";

const POLL_MS = 10_000;
const SHOWN = 20;

const TONE_DOT: Record<ActivityTone, string> = {
  good: "bg-primary",
  wait: "bg-status-stale",
  muted: "bg-muted-foreground/40",
  bad: "bg-status-conflicted",
};

const TONE_LABEL: Record<ActivityTone, string> = {
  good: "Done",
  wait: "Waiting on your team",
  muted: "No action",
  bad: "Problem",
};

/** Persisted integration events. The live socket refreshes this list; polling is only a disconnected fallback. */
export function IntegrationActivity({ data }: { data: IntegrationsViewData }) {
  const router = useRouter();
  const live = useLiveUpdates();
  const [snapshot, setSnapshot] = useState<IntegrationActivitySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const newest = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = () =>
      startTransition(async () => {
        const next = await fetchIntegrationActivity();
        if (cancelled) return;
        if ("error" in next) setError(next.error);
        else {
          setError(null);
          setSnapshot(next);
          const head = next.events[0]?.id ?? null;
          // New recorded activity also changes the connection cards (last checked, status); refresh them.
          if (newest.current !== null && head !== newest.current) router.refresh();
          newest.current = head ?? "";
        }
      });
    tick();
    const id = live?.state === "live" ? null : setInterval(tick, POLL_MS);
    const unsubscribe = live?.subscribe(tick);
    return () => {
      cancelled = true;
      if (id !== null) clearInterval(id);
      unsubscribe?.();
    };
  }, [router, live]);

  const lines = (snapshot?.events ?? [])
    .map((e) => ({ e, line: describeActivity(e) }))
    .filter((x): x is { e: (typeof x)["e"]; line: NonNullable<(typeof x)["line"]> } => x.line !== null)
    .slice(0, SHOWN);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Panel
        title="Activity"
        description={
          live?.state === "live"
            ? "What each check read: every message, and whether it was received. Updates when a new event is recorded."
            : `What each check read: every message, and whether it was received. Refreshes every ${POLL_MS / 1000} seconds while live updates are disconnected.`
        }
        icon={Cable}
        actions={snapshot ? <span className="font-mono text-xs text-muted-foreground">{formatDateTime(snapshot.asOf)}</span> : null}
      >
        {error ? (
          <p role="alert" className="mb-2 text-dense text-destructive">
            {error}
          </p>
        ) : null}
        {!snapshot && !error ? (
          <p className="text-dense text-text-tertiary">Loading recorded events…</p>
        ) : lines.length === 0 ? (
          <p className="text-dense text-text-tertiary">
            Nothing recorded yet. New mail and records appear here as soon as a check reads them.
          </p>
        ) : (
          <ol className="relative space-y-3 border-l border-border pl-4" aria-label="Recent integration events">
            {lines.map(({ e, line }) => (
              <li key={e.id} className="relative text-dense">
                <span
                  aria-hidden="true"
                  className={cn("absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-card", TONE_DOT[line.tone])}
                />
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-semibold">{line.source}</span>
                  {line.subject ? (
                    <span className="min-w-0 max-w-full truncate text-foreground" title={line.subject}>
                      &ldquo;{line.subject}&rdquo;
                    </span>
                  ) : null}
                  <time dateTime={e.occurredAt} className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                    {formatDateTime(e.occurredAt)}
                  </time>
                </div>
                <p className={cn("mt-0.5 text-muted-foreground", line.tone === "bad" && "text-destructive")}>
                  <span className="sr-only">{TONE_LABEL[line.tone]}: </span>
                  {line.text}
                  {line.link ? (
                    <>
                      {" "}
                      <Link href={line.link.href} className="font-medium text-foreground underline underline-offset-4">
                        {line.link.label}
                      </Link>
                    </>
                  ) : null}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <Panel title="API access" description="For systems that push signals (ingest API) or query records (read-only MCP tools)." icon={Webhook}>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-dense">
          <dt className="text-muted-foreground">Ingest API</dt>
          <dd>
            <span className="font-mono text-xs">POST /api/signals</span>
            <span className="block text-xs text-muted-foreground">{data.ingest.activeKeys} active key(s)</span>
          </dd>
          <dt className="text-muted-foreground">MCP tools</dt>
          <dd>
            <span className="font-mono text-xs">POST /api/mcp</span>
            <span className="block text-xs text-muted-foreground">
              {data.mcp.activeKeys} active key(s) · {data.mcp.tools.length} tools
            </span>
          </dd>
        </dl>
        {data.ingest.bySystem.length > 0 ? (
          <>
            <h3 className="mt-4 text-dense font-semibold">Signals by source system</h3>
            <ul className="mt-1.5 space-y-1" aria-label="Signals by source system">
              {data.ingest.bySystem.slice(0, 6).map((s) => (
                <li key={s.system} className="flex justify-between gap-3 text-dense">
                  <span className="truncate">{providerById(s.system)?.name ?? s.system}</span>
                  <span className="num font-mono text-xs text-muted-foreground">{s.count}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {data.canManage ? (
          <Link href="/settings?tab=api-keys" className="mt-4 inline-flex items-center gap-1.5 text-dense font-medium text-foreground underline-offset-4 hover:underline">
            <KeyRound className="size-3.5" aria-hidden="true" />
            Manage API keys
          </Link>
        ) : null}
      </Panel>
    </div>
  );
}
