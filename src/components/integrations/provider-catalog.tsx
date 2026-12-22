"use client";

import { useState } from "react";
import { Check, Clock, Plus } from "lucide-react";
import { StatusChip } from "@/components/status/chip";
import { Button } from "@/components/ui/button";
import {
  CATEGORY_LABEL,
  isConnectableProvider,
  PROVIDERS,
  type ProviderCategory,
  type ProviderDefinition,
} from "@/lib/integrations/providers/registry";
import { cn } from "@/lib/utils";
import { ConnectDialog } from "./connect-dialog";
import type { IntegrationsViewData } from "./types";

type Filter = "all" | ProviderCategory;
const FILTERS: Filter[] = ["all", "mailbox", "erp", "logistics"];

/**
 * Why a provider cannot be connected right now, or null when it can. A missing OAuth app is not a blocker:
 * the connect dialog lets a manager add the organization's own app.
 */
export function connectBlocker(provider: ProviderDefinition, data: Pick<IntegrationsViewData, "canManage" | "setup">): string | null {
  if (provider.status !== "available" || !isConnectableProvider(provider.id)) return "Coming soon";
  if (!data.canManage) return "Managers only";
  if (!data.setup.encryption) return "Server needs INTEGRATIONS_ENCRYPTION_KEY";
  return null;
}

function ProviderCard({ provider, data, connectedCount }: { provider: ProviderDefinition; data: IntegrationsViewData; connectedCount: number }) {
  const soon = provider.status !== "available";
  const blocker = connectBlocker(provider, data);
  const blockerId = `${provider.id}-blocker`;
  return (
    <li className={cn("flex flex-col rounded-2xl border border-border/70 bg-card p-4 transition-shadow hover:shadow-float", soon && "bg-surface-sunken/60")}>
      <div className="flex items-start justify-between gap-3">
        <span className={cn("flex size-11 items-center justify-center rounded-xl border bg-background shadow-sm", soon && "opacity-70")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
          <img src={provider.logo} alt="" className="size-6" />
        </span>
        {connectedCount > 0 ? (
          <StatusChip tone="good" Icon={Check} label={`${connectedCount} connected`} />
        ) : soon ? (
          <StatusChip tone="muted" Icon={Clock} label="Coming soon" />
        ) : null}
      </div>
      <h3 className="mt-3 text-sm font-semibold">{provider.name}</h3>
      <p className="mt-0.5 line-clamp-2 flex-1 text-xs text-muted-foreground">{provider.summary}</p>
      {soon || !isConnectableProvider(provider.id) ? null : (
        <div className="mt-3">
          {blocker ? (
            <>
              <Button variant="outline" size="sm" disabled aria-describedby={blockerId}>
                <Plus aria-hidden="true" />
                Connect
              </Button>
              <p id={blockerId} className="mt-1.5 text-xs text-muted-foreground">
                {blocker}
              </p>
            </>
          ) : (
            <ConnectDialog
              provider={{ ...provider, id: provider.id }}
              platform={data.setup.platform[provider.id]}
              ownApp={data.setup.ownApps[provider.id]}
              trigger={
                <Button size="sm" variant={connectedCount > 0 ? "outline" : "default"}>
                  <Plus aria-hidden="true" />
                  {connectedCount > 0 ? "Connect another" : "Connect"}
                </Button>
              }
            />
          )}
        </div>
      )}
    </li>
  );
}

export function ProviderCatalog({ data }: { data: IntegrationsViewData }) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = PROVIDERS.filter((p) => filter === "all" || p.category === filter).sort(
    (a, b) => Number(a.status !== "available") - Number(b.status !== "available"),
  );
  const counts = new Map<string, number>();
  for (const c of data.connections) counts.set(c.provider, (counts.get(c.provider) ?? 0) + 1);

  return (
    <section aria-labelledby="catalog-title" className="rounded-2xl bg-card p-5 shadow-float md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="catalog-title" className="text-base font-semibold">
            Catalog
          </h2>
        </div>
        <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
                filter === f && "bg-card text-foreground shadow-sm",
              )}
            >
              {f === "all" ? "All" : CATEGORY_LABEL[f]}
            </button>
          ))}
        </div>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Providers">
        {shown.map((p) => (
          <ProviderCard key={p.id} provider={p} data={data} connectedCount={counts.get(p.id) ?? 0} />
        ))}
      </ul>
    </section>
  );
}
