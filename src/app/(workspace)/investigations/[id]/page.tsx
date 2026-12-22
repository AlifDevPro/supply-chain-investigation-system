import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseWorkspace } from "@/components/investigation/case-workspace";
import { PageHeader } from "@/components/common/page-header";
import { FreshnessIndicator } from "@/components/provenance/freshness-indicator";
import { DataErrorView } from "@/components/states/data-error-view";
import { StaleDataBanner } from "@/components/states/state-views";
import { NotFoundError, getInvestigationDetail, getOperatorAvailability } from "@/lib/data";
import { settle } from "@/lib/data/settle";
import { requireMember } from "@/lib/runtime";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: decodeURIComponent(id) };
}

export default async function InvestigationPage({ params }: Props) {
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId);
  const result = await settle(getInvestigationDetail(id));

  if (!result.ok) {
    if (result.error instanceof NotFoundError) notFound();
    return (
      <div className="space-y-5">
        <PageHeader title={id} description="Investigation" />
        <DataErrorView error={result.error} what="this investigation" />
      </div>
    );
  }

  const { freshness, detail, ai, actionDigests } = result.data;
  const session = await requireMember();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <FreshnessIndicator asOf={freshness.asOf} source={freshness.source} stale={freshness.stale} />
      </div>
      {freshness.stale ? <StaleDataBanner>{freshness.note}</StaleDataBanner> : null}
      <CaseWorkspace
        detail={detail}
        operator={detail.runs !== undefined ? getOperatorAvailability() : undefined}
        ai={ai}
        actionControls={{ persisted: detail.runs !== undefined, role: session.role, digests: actionDigests }}
      />
    </div>
  );
}
