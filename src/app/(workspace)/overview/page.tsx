import type { Metadata } from "next";
import Link from "next/link";
import { Activity, ChartPie, ClipboardCheck, FolderSearch, PackageX, Radio, ScrollText, TriangleAlert } from "lucide-react";
import { MetricCard, type MetricDefinition } from "@/components/common/metric-card";
import { PageHeader } from "@/components/common/page-header";
import { InfoHint } from "@/components/common/info-hint";
import { Panel } from "@/components/common/panel";
import { InvestigationsTable } from "@/components/investigations/investigations-table";
import { AttentionList } from "@/components/overview/attention-list";
import { LifecycleFlow } from "@/components/overview/lifecycle-flow";
import { RecentEvents } from "@/components/overview/recent-events";
import { RecentSignals } from "@/components/overview/recent-signals";
import { StageDistribution } from "@/components/overview/stage-distribution";
import { FreshnessIndicator } from "@/components/provenance/freshness-indicator";
import { DataErrorView } from "@/components/states/data-error-view";
import { ConnectSourcesEmpty } from "@/components/states/connect-sources-empty";
import { StaleDataBanner } from "@/components/states/state-views";
import { getOverviewData, viewerCanManage } from "@/lib/data";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Overview" };

function definitions(casesSource: string): Record<"active" | "review" | "orders" | "shortages", MetricDefinition> {
  const SOURCE = `Cases opened by case-rules.v1 from your organization's ingested signals (${casesSource}).`;
  const SNAPSHOT = "Read from the store when the page loaded; no rolling time window.";
  return {
  active: {
    formula: "Count of cases whose state is not resolved, rejected, dismissed, failed or cancelled.",
    source: SOURCE,
    window: SNAPSHOT,
  },
  review: {
    formula: "Count of active cases in state needs_review or awaiting_approval.",
    source: SOURCE,
    window: SNAPSHOT,
  },
  orders: {
    formula:
      "Sum of affected production orders across active cases with a quantified impact. Split by whether the impact calculation is verified.",
    source: SOURCE,
    window: SNAPSHOT,
  },
  shortages: {
    formula:
      "Count of active cases with a material deficit calculated by the deterministic rule shortage.v1. Split by verified vs provisional.",
    source: SOURCE,
    window: SNAPSHOT,
  },
  };
}

export default async function OverviewPage() {
  const [result, canManage] = await Promise.all([settle(getOverviewData()), viewerCanManage()]);

  const header = (fresh?: { asOf: string; source: string; stale: boolean }) => (
    <PageHeader
      title="Overview"
      description="What needs a decision now, what is still unverified, and what is moving through the pipeline."
      actions={fresh ? <FreshnessIndicator asOf={fresh.asOf} source={fresh.source} stale={fresh.stale} /> : null}
    />
  );

  if (!result.ok) {
    return (
      <div className="space-y-6">
        {header()}
        <DataErrorView error={result.error} what="the overview" />
      </div>
    );
  }

  const { freshness, metrics, attention, cases, recentSignals, recentEvents, distribution, sources, casesAsOf } = result.data;
  const DEFS = definitions(sources.cases);

  return (
    <div className="space-y-6">
      {header(freshness)}
      {freshness.stale ? <StaleDataBanner>{freshness.note}</StaleDataBanner> : null}

      {cases.length === 0 ? (
        recentSignals.length === 0 ? (
          <ConnectSourcesEmpty canManage={canManage} />
        ) : (
          <ConnectSourcesEmpty title="No investigations yet" canManage={canManage}>
            {recentSignals.length} signal(s) received; none needed a case yet.
          </ConnectSourcesEmpty>
        )
      ) : (
        <>
          <LifecycleFlow rows={distribution} source={sources.cases} />

          <section aria-labelledby="attention-title" className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="attention-title" className="flex items-center gap-2 font-serif text-xl font-semibold">
                Needs attention
                <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs font-normal text-muted-foreground">{attention.length}</span>
                <InfoHint label="Needs attention">Sorted by severity, then most recent update.</InfoHint>
              </h2>
            </div>
            <AttentionList items={attention} />
          </section>

          <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Active investigations"
              icon={<FolderSearch strokeWidth={2.25} />}
              value={metrics.activeInvestigations}
              qualifier="Open cases, any lifecycle state"
              definition={DEFS.active}
              asOf={casesAsOf}
            />
            <MetricCard
              label="Awaiting review"
              icon={<ClipboardCheck strokeWidth={2.25} />}
              value={metrics.awaitingReview}
              qualifier="Need a human decision"
              definition={DEFS.review}
              asOf={casesAsOf}
              tone={metrics.awaitingReview > 0 ? "attention" : "default"}
            />
            <MetricCard
              label="Orders potentially at risk"
              icon={<TriangleAlert strokeWidth={2.25} />}
              split={metrics.ordersAtRisk}
              value={metrics.ordersAtRisk.total}
              qualifier={`${metrics.ordersAtRisk.verified} verified · ${metrics.ordersAtRisk.provisional} provisional`}
              definition={DEFS.orders}
              asOf={casesAsOf}
            />
            <MetricCard
              label="Material shortages under investigation"
              icon={<PackageX strokeWidth={2.25} />}
              split={metrics.shortages}
              value={metrics.shortages.total}
              qualifier={`${metrics.shortages.verified} verified · ${metrics.shortages.provisional} provisional`}
              definition={DEFS.shortages}
              asOf={casesAsOf}
            />
          </section>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Panel
              title="Investigations"
              icon={Activity}
              description={`Most recently updated first. Source: ${sources.cases}; opened from ingested signals by case-rules.v1.`}
              actions={
                <Link href="/investigations" className="text-dense font-medium text-primary underline-offset-2 hover:underline">
                  View all
                </Link>
              }
              bodyClassName="p-3"
            >
              <InvestigationsTable cases={cases} compact pageSize={6} showFilters={false} />
            </Panel>

            <div className="space-y-5">
              <Panel title="Recent signals" icon={Radio} description={`As received, with how each was handled. Source: ${sources.signals}.`}>
                <RecentSignals signals={recentSignals} />
              </Panel>
              <Panel title="Stage distribution" icon={ChartPie} description="Cases by lifecycle state.">
                <StageDistribution rows={distribution} />
              </Panel>
            </div>
          </div>

          <Panel
            title="Recent important events"
            icon={ScrollText}
            description={`Failures, waits for review, and case or action events. Source: ${sources.events}.`}
            actions={
              <Link href="/live-activity" className="text-dense font-medium text-primary underline-offset-2 hover:underline">
                Open Live Activity
              </Link>
            }
          >
            <RecentEvents events={recentEvents} />
          </Panel>
        </>
      )}
    </div>
  );
}
