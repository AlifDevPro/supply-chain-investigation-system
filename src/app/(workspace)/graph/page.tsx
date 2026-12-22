import type { Metadata } from "next";
import { ExploreFrame } from "@/components/common/explore-frame";
import { SupplyGraphView } from "@/components/graph/supply-graph";
import { getGraphData } from "@/lib/data/pages";
import { settle } from "@/lib/data/settle";
import { ConnectSourcesEmpty } from "@/components/states/connect-sources-empty";
import { viewerCanManage } from "@/lib/data";

export const metadata: Metadata = { title: "Supply Chain Graph" };

const DESCRIPTION = "Recorded relationships among suppliers, orders, materials, factories and shipments. Verified links come from foreign keys.";

export default async function GraphPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const search = await searchParams;
  const [result, canManage] = await Promise.all([settle(getGraphData(search)), viewerCanManage()]);
  if (!result.ok) {
    return <ExploreFrame title="Supply Chain Graph" description={DESCRIPTION} error={result.error} what="the supply-chain graph" />;
  }
  return (
    <ExploreFrame
      title="Supply Chain Graph"
      description={DESCRIPTION}
      freshness={result.data.freshness}
      what="the supply-chain graph"
      isEmpty={result.data.graph.nodes.length === 0}
      emptyView={
        result.data.options.every((o) => o.kind === "all") ? (
          <ConnectSourcesEmpty title="No business records yet" canManage={canManage}>
            Connect Zoho Inventory to import orders, items and stock.
          </ConnectSourcesEmpty>
        ) : undefined
      }
      emptyTitle="No relationships in this view"
      emptyBody="Nothing is linked to this focus. Choose another record."
    >
      <SupplyGraphView
        graph={result.data.graph}
        options={result.data.options}
        focus={result.data.focus}
        expanded={result.data.expanded}
        expandable={result.data.expandable}
        truncated={result.data.truncated}
      />
    </ExploreFrame>
  );
}
