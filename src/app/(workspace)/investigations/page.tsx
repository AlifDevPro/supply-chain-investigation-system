import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/common/page-header";
import { InvestigationsTable } from "@/components/investigations/investigations-table";
import { FreshnessIndicator } from "@/components/provenance/freshness-indicator";
import { DataErrorView } from "@/components/states/data-error-view";
import { EmptyState, StaleDataBanner } from "@/components/states/state-views";
import { ConnectSourcesEmpty } from "@/components/states/connect-sources-empty";
import { listInvestigations, viewerCanManage } from "@/lib/data";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Investigations" };

const DESCRIPTION = "Every case opened from an operational signal, with its verification posture and owner.";

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = await searchParams;
  const [result, canManage] = await Promise.all([settle(listInvestigations(search)), viewerCanManage()]);

  if (!result.ok) {
    return (
      <div className="space-y-5">
        <PageHeader title="Investigations" description={DESCRIPTION} />
        <DataErrorView error={result.error} what="investigations" />
      </div>
    );
  }

  const { freshness, cases, ref } = result.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title="Investigations"
        description={DESCRIPTION}
        actions={<FreshnessIndicator asOf={freshness.asOf} source={freshness.source} stale={freshness.stale} />}
      />
      {ref ? (
        <p className="text-dense text-muted-foreground">
          Filtered to cases mentioning <span className="font-mono text-xs">{ref}</span>.{" "}
          <Link href="/investigations" className="text-primary underline-offset-2 hover:underline">
            Clear filter
          </Link>
        </p>
      ) : null}
      {freshness.stale ? <StaleDataBanner>{freshness.note}</StaleDataBanner> : null}
      {cases.length === 0 && !ref ? (
        <ConnectSourcesEmpty title="No investigations yet" canManage={canManage}>
          Cases open from incoming signals, like a supplier delay email.
        </ConnectSourcesEmpty>
      ) : cases.length === 0 ? (
        <EmptyState title={ref ? "No matching investigations" : "No investigations yet"}>
          {ref
            ? `No case title, summary or id contains “${ref}”. Clear the filter or pick another record from the graph.`
            : "Filtered-out signals are still in Live Activity."}
        </EmptyState>
      ) : (
        <div className="rounded-2xl bg-card p-3 shadow-float">
          <InvestigationsTable cases={cases} pageSize={10} />
        </div>
      )}
    </div>
  );
}
