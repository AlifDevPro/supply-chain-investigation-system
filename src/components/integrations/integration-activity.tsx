"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Cable, KeyRound, Webhook } from "lucide-react";
import { fetchIntegrationActivity, type IntegrationActivitySnapshot } from "@/app/(workspace)/integrations/actions";
import { Panel } from "@/components/common/panel";
import { Chip } from "@/components/status/chip";
import { formatDateTime } from "@/lib/format";
import { providerById } from "@/lib/integrations/providers/registry";
import { cn } from "@/lib/utils";
import type { IntegrationsViewData } from "./types";

const POLL_MS = 10_000;

const EVENT_TEXT: Record<string, string> = {
  "connector.connected": "Source connected",
  "connector.disconnected": "Source disconnected",
  "connector.poll_started": "Sync started",
  "connector.poll_completed": "Sync completed",
  "connector.poll_failed": "Sync failed",
};

function sourceName(metadata: Record<string, string | number | boolean>): string | null {
  const id = metadata.connector;
  return typeof id === "string" ? (providerById(id)?.name ?? id) : typeof metadata.tool === "string" ? metadata.tool : null;
}

/** Persisted integration events, polled. Nothing here is animated progress. */
export function IntegrationActivity({ data }: { data: IntegrationsViewData }) {
  const [snapshot, setSnapshot] = useState<IntegrationActivitySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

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
        }
      });
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const events = snapshot?.events ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Panel
        title="Activity"
        description={`Recorded connection and sync events. Refreshes every ${POLL_MS / 1000} seconds.`}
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
        ) : events.length === 0 ? (
          <p className="text-dense text-text-tertiary">No events yet</p>
        ) : (
          <ol className="relative space-y-3 border-l border-border pl-4" aria-label="Recent integration events">
            {events.slice(0, 12).map((e) => (
              <li key={e.id} className="relative flex flex-wrap items-center gap-x-2 gap-y-1 text-dense">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-card",
                    e.status === "failed" ? "bg-status-conflicted" : "bg-primary",
                  )}
                />
                <Chip className={cn(e.status === "failed" && "bg-status-conflicted-bg text-status-conflicted")}>{EVENT_TEXT[e.type] ?? e.type}</Chip>
                <span className="font-medium">{sourceName(e.metadata) ?? "—"}</span>
                {typeof e.metadata.signalsIngested === "number" ? (
                  <span className="num font-mono text-xs text-muted-foreground">+{e.metadata.signalsIngested}</span>
                ) : null}
                {e.errorClass ? <span className="font-mono text-xs text-destructive">{e.errorClass}</span> : null}
                <time dateTime={e.occurredAt} className="ml-auto font-mono text-xs text-muted-foreground">
                  {formatDateTime(e.occurredAt)}
                </time>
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
