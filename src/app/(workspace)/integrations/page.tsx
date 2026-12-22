import type { Metadata } from "next";
import { ExploreFrame } from "@/components/common/explore-frame";
import { IntegrationsView } from "@/components/integrations/integrations-view";
import { getIntegrationsData } from "@/lib/data/integrations";
import { settle } from "@/lib/data/settle";

export const metadata: Metadata = { title: "Integrations" };

const DESCRIPTION = "Connect your mailbox and ERP with read-only access. Status shows only what was recorded.";

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const result = await settle(getIntegrationsData(await searchParams));
  if (!result.ok) {
    return <ExploreFrame title="Integrations" description={DESCRIPTION} error={result.error} what="integrations" />;
  }
  const { freshness, ...data } = result.data;
  return (
    <ExploreFrame title="Integrations" description={DESCRIPTION} freshness={freshness} what="integrations">
      <IntegrationsView data={data} />
    </ExploreFrame>
  );
}
