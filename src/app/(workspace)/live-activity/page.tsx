import type { Metadata } from "next";
import { EventLog } from "@/components/activity/event-log";
import { PipelineStageRail } from "@/components/activity/pipeline-stage-rail";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { ConnectionStatus } from "@/components/provenance/connection-status";
import { FreshnessIndicator } from "@/components/provenance/freshness-indicator";
import { DataErrorView } from "@/components/states/data-error-view";
import { EmptyState, StaleDataBanner } from "@/components/states/state-views";
import { ConnectSourcesEmpty } from "@/components/states/connect-sources-empty";
import { getActivityData, getOperatorAvailability, viewerCanManage } from "@/lib/data";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Live Activity" };

const DESCRIPTION =
  "The recorded lifecycle of each signal, one event per processing step, with server timestamps and measured durations. These are persisted events read when the page loaded, not a live stream: reload to see new ones. A stage counts as reached only if an event for it exists.";

function loadedAt(iso: string) {
  return `loaded ${new Date(iso).toISOString().slice(11, 16)} UTC`;
}

export default async function LiveActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filter = typeof params.filter === "string" ? params.filter : null;
  const integrationOnly = filter === "integration";
  const [result, canManage] = await Promise.all([settle(getActivityData()), viewerCanManage()]);

  if (!result.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title="Live Activity" description={DESCRIPTION} />
        <DataErrorView error={result.error} what="the event stream" />
      </div>
    );
  }

  const { freshness, events: allEvents, stages, signals, mode, ai } = result.data;
  const events = integrationOnly ? allEvents.filter((e) => e.stage === "integration") : allEvents;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Live Activity"
        description={DESCRIPTION}
        actions={
          <>
            <ConnectionStatus
              state={freshness.stale ? "stale" : mode === "persisted snapshot" ? "snapshot" : "connected"}
              detail={loadedAt(freshness.asOf)}
            />
            <FreshnessIndicator asOf={freshness.asOf} source={freshness.source} stale={freshness.stale} />
          </>
        }
      />
      <nav aria-label="Event filter" className="inline-flex gap-1 rounded-lg bg-muted p-1 text-xs font-medium">
        <a
          href="/live-activity"
          aria-current={!integrationOnly ? "page" : undefined}
          className={!integrationOnly ? "rounded-md bg-card px-3 py-1 text-foreground shadow-sm" : "rounded-md px-3 py-1 text-muted-foreground hover:text-foreground"}
        >
          All stages
        </a>
        <a
          href="/live-activity?filter=integration"
          aria-current={integrationOnly ? "page" : undefined}
          className={integrationOnly ? "rounded-md bg-card px-3 py-1 text-foreground shadow-sm" : "rounded-md px-3 py-1 text-muted-foreground hover:text-foreground"}
        >
          Integrations &amp; MCP
        </a>
      </nav>
      {freshness.stale ? <StaleDataBanner>{freshness.note}</StaleDataBanner> : null}

      {allEvents.length === 0 ? (
        <ConnectSourcesEmpty title="No signals received yet" canManage={canManage}>
          Signals from your mailbox, ERP or the ingest API appear here, step by step.
        </ConnectSourcesEmpty>
      ) : events.length === 0 ? (
        <EmptyState title={integrationOnly ? "No integration events recorded" : "No events recorded"}>
          {integrationOnly
            ? "Run Sync now on a connection, then reload."
            : "Each processing step appears here when signals arrive."}
        </EmptyState>
      ) : (
        <>
          {!integrationOnly ? (
            <Panel
              title="Pipeline stages"
              description="Signals and cases whose latest event at each stage has the status shown. Counts are recorded events, not progress."
            >
              <PipelineStageRail summary={stages} />
            </Panel>
          ) : null}
          <Panel
            title={integrationOnly ? "Integration event log" : "Event log"}
            description={
              integrationOnly
                ? "Tool and connector events only. A call appears as completed stages only when those events were persisted."
                : "Newest first. Open a trace to see every recorded step for one signal."
            }
            bodyClassName="p-3"
          >
            <EventLog events={events} signals={signals} operator={getOperatorAvailability()} ai={ai} />
          </Panel>
        </>
      )}
    </div>
  );
}
