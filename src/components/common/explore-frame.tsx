import { PageHeader } from "@/components/common/page-header";
import { FreshnessIndicator } from "@/components/provenance/freshness-indicator";
import { DataErrorView } from "@/components/states/data-error-view";
import { EmptyState, StaleDataBanner } from "@/components/states/state-views";
import type { Freshness } from "@/lib/data";

/** Shared chrome for the read-only explore and govern pages. */
export function ExploreFrame({
  title,
  description,
  freshness,
  error,
  what,
  emptyTitle,
  emptyBody,
  isEmpty,
  emptyView,
  children,
}: {
  title: string;
  description: string;
  freshness?: Freshness;
  error?: unknown;
  what: string;
  emptyTitle?: string;
  emptyBody?: React.ReactNode;
  /** Replaces the generic empty state, e.g. with the connect-a-source prompt. */
  emptyView?: React.ReactNode;
  isEmpty?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={description}
        actions={freshness ? <FreshnessIndicator asOf={freshness.asOf} source={freshness.source} stale={freshness.stale} /> : null}
      />
      {freshness?.stale && freshness.note ? <StaleDataBanner>{freshness.note}</StaleDataBanner> : null}
      {error ? <DataErrorView error={error} what={what} /> : isEmpty ? (emptyView ?? <EmptyState title={emptyTitle ?? "Nothing here"}>{emptyBody}</EmptyState>) : children}
    </div>
  );
}
