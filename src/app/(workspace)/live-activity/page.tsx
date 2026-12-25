import type { Metadata } from "next";
import { ActivityFeed } from "@/components/activity/activity-feed";
import { ActivityFlowLive } from "@/components/activity/activity-flow-live";
import { EventLog } from "@/components/activity/event-log";
import { buildActivityFeed } from "@/components/activity/feed";
import { buildActivityFlow } from "@/components/activity/flow";
import { PipelineStageRail } from "@/components/activity/pipeline-stage-rail";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { DataErrorView } from "@/components/states/data-error-view";
import { StaleDataBanner } from "@/components/states/state-views";
import { ConnectSourcesEmpty } from "@/components/states/connect-sources-empty";
import { getActivityData, getOperatorAvailability, viewerCanManage } from "@/lib/data";
import { settle } from "@/lib/data/settle";
import { getSessionRuntime } from "@/lib/runtime";
import type { FlowAccount } from "@/components/activity/flow";

export const metadata: Metadata = { title: "Live Activity" };

const DESCRIPTION =
  "Every message and update the platform received, where it came from and what happened to it. The page updates when a new event is recorded.";

/** Connected accounts for this organization. */
async function flowAccounts(): Promise<FlowAccount[]> {
  const rt = await getSessionRuntime();
  const connections = await rt.connections.list(rt.tenantId, { limit: 50 });
  return connections.filter((c) => c.status !== "revoked").map((c) => ({ provider: c.provider, name: c.accountLabel }));
}

export default async function LiveActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const technical = params.view === "technical";
  const [result, canManage, accounts] = await Promise.all([settle(getActivityData()), viewerCanManage(), flowAccounts()]);

  if (!result.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title="Live Activity" description={DESCRIPTION} />
        <DataErrorView error={result.error} what="the event stream" />
      </div>
    );
  }

  const { freshness, events, stages, signals, ai } = result.data;

  return (
    <div className="space-y-5">
      <PageHeader title="Live Activity" description={DESCRIPTION} />
      {freshness.stale ? <StaleDataBanner>{freshness.note}</StaleDataBanner> : null}

      {events.length === 0 && signals.length === 0 ? (
        <ConnectSourcesEmpty title="Nothing received yet" canManage={canManage}>
          Messages from your mailbox, ERP or the ingest API appear here with what happened to each one.
        </ConnectSourcesEmpty>
      ) : technical ? (
        <>
          <Panel
            title="Pipeline stages"
            description="Signals and cases whose latest event at each stage has the status shown. Counts are recorded events, not progress."
          >
            <PipelineStageRail summary={stages} />
          </Panel>
          <Panel title="Event log" description="One recorded event per processing step, newest first, with server timestamps and measured durations." bodyClassName="p-3">
            <EventLog events={events} signals={signals} operator={getOperatorAvailability()} ai={ai} />
          </Panel>
        </>
      ) : (
        <>
          <ActivityFlowLive initial={buildActivityFlow(signals, accounts)} />
          <Panel
            title="Activity"
            description="Newest first. Open Steps to see each recorded processing step behind a row."
            className="shadow-none"
            bodyClassName="p-3"
          >
            <ActivityFeed items={buildActivityFeed(events, signals)} events={events} signals={signals} operator={getOperatorAvailability()} ai={ai} />
          </Panel>
        </>
      )}
    </div>
  );
}
