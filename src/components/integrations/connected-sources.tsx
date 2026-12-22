"use client";

import { Settings2 } from "lucide-react";
import { InfoHint } from "@/components/common/info-hint";
import { StatusChip } from "@/components/status/chip";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { providerById } from "@/lib/integrations/providers/registry";
import { ConnectionSheet, SyncNowForm } from "./connection-sheet";
import { connectionStatus, errorText } from "./connection-status";
import type { ConnectionView } from "./types";

function ConnectionCard({ connection, canManage }: { connection: ConnectionView; canManage: boolean }) {
  const provider = providerById(connection.provider)!;
  const status = connectionStatus(connection);
  const last = connection.runs[0];
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
          <img src={provider.logo} alt="" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" title={connection.accountLabel}>
            {connection.accountLabel}
          </p>
          <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {provider.name}
            {connection.gmailLabel ? <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[11px]">{connection.gmailLabel}</span> : null}
            {connection.credentialSource === "organization" ? <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px]">Own app</span> : null}
          </p>
        </div>
      </div>
      <div className="space-y-1">
        <StatusChip {...status} />
        <p className="text-xs text-muted-foreground">
          {last
            ? `${formatDateTime(last.at)} · +${last.signalsIngested}`
            : connection.lastSyncAt
              ? `Last attempt ${formatDateTime(connection.lastSyncAt)}`
              : "Run a first sync"}
        </p>
        {connection.lastErrorClass ? <p className="text-xs text-destructive">{errorText(connection.lastErrorClass)}</p> : null}
      </div>
      <div className="mt-auto flex flex-wrap items-start gap-2">
        {canManage ? <SyncNowForm connectionId={connection.id} /> : null}
        <ConnectionSheet
          connection={connection}
          canManage={canManage}
          trigger={
            <Button size="sm" variant="ghost">
              <Settings2 aria-hidden="true" />
              Details
            </Button>
          }
        />
      </div>
    </li>
  );
}

export function ConnectedSources({ connections, canManage }: { connections: ConnectionView[]; canManage: boolean }) {
  if (connections.length === 0) return null;
  return (
    <section aria-labelledby="connected-title" className="rounded-2xl bg-card p-5 shadow-float md:p-6">
      <div className="flex items-center gap-1.5">
        <h2 id="connected-title" className="text-base font-semibold">
          Connected sources
        </h2>
        <InfoHint label="Connected sources">
          Status shows what was recorded: the stored grant and the result of the last sync. Scheduled syncs run with{" "}
          <code className="font-mono text-xs">npm run integrations:poll</code>.
        </InfoHint>
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Connected sources">
        {connections.map((c) => (
          <ConnectionCard key={c.id} connection={c} canManage={canManage} />
        ))}
      </ul>
    </section>
  );
}
