"use client";

import { ArrowRight, Check, Clock } from "lucide-react";
import { StatusChip } from "@/components/status/chip";
import { Button } from "@/components/ui/button";
import {
  CATEGORY_LABEL,
  isConnectableProvider,
  PROVIDERS,
  type ConnectableProviderId,
  type ProviderDefinition,
} from "@/lib/integrations/providers/registry";
import { ConnectDialog } from "./connect-dialog";
import { LogoTile } from "./logo-tile";
import type { IntegrationsViewData } from "./types";

const SERVER_CLIENT_VARS: Record<ConnectableProviderId, string> = {
  gmail: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET",
  zoho_inventory: "ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET",
};

/** Why a provider cannot be connected right now, or null when it can. */
export function connectBlocker(provider: ProviderDefinition, data: Pick<IntegrationsViewData, "canManage" | "setup">): string | null {
  if (provider.status !== "available" || !isConnectableProvider(provider.id)) return "Coming soon";
  if (!data.canManage) return "Managers only";
  if (!data.setup.encryption) return "Server needs INTEGRATIONS_ENCRYPTION_KEY";
  if (!data.setup.platform[provider.id] && !data.setup.ownApps[provider.id]) return `Server needs ${SERVER_CLIENT_VARS[provider.id]}`;
  return null;
}

function AvailableCard({ provider, data, connectedCount }: { provider: ProviderDefinition; data: IntegrationsViewData; connectedCount: number }) {
  const blocker = connectBlocker(provider, data);
  const blockerId = `${provider.id}-blocker`;
  return (
    <li className="flex flex-col rounded-2xl bg-muted/60 p-5">
      <div className="flex items-start justify-between gap-3">
        <LogoTile src={provider.logo} size="lg" />
        {connectedCount > 0 ? <StatusChip tone="good" Icon={Check} label={`${connectedCount} connected`} /> : null}
      </div>
      <h3 className="mt-4 text-base font-semibold">{provider.name}</h3>
      <p className="text-xs text-muted-foreground">{provider.vendor}</p>
      <p className="mt-2 flex-1 text-dense text-muted-foreground">{provider.summary}</p>
      <div className="mt-4">
        {blocker || !isConnectableProvider(provider.id) ? (
          <>
            <Button size="sm" variant="outline" disabled aria-describedby={blockerId}>
              Connect
            </Button>
            <p id={blockerId} className="mt-1.5 text-xs text-muted-foreground">
              {blocker}
            </p>
          </>
        ) : (
          <ConnectDialog
            provider={{ ...provider, id: provider.id }}
            trigger={
              <Button size="sm" variant={connectedCount > 0 ? "outline" : "default"}>
                {connectedCount > 0 ? "Connect another" : "Connect"}
                <ArrowRight aria-hidden="true" />
              </Button>
            }
          />
        )}
      </div>
    </li>
  );
}

export function ProviderCatalog({ data }: { data: IntegrationsViewData }) {
  const available = PROVIDERS.filter((p) => p.status === "available");
  const soon = PROVIDERS.filter((p) => p.status !== "available");
  const counts = new Map<string, number>();
  for (const c of data.connections) counts.set(c.provider, (counts.get(c.provider) ?? 0) + 1);

  return (
    <section aria-labelledby="catalog-title" className="rounded-2xl bg-card p-5 shadow-float md:p-6">
      <h2 id="catalog-title" className="text-base font-semibold">
        Sources
      </h2>
      <ul className="mt-4 grid gap-3 md:grid-cols-2" aria-label="Providers">
        {available.map((p) => (
          <AvailableCard key={p.id} provider={p} data={data} connectedCount={counts.get(p.id) ?? 0} />
        ))}
      </ul>

      <div className="mt-6 flex items-center gap-2">
        <h3 className="text-dense font-semibold">Coming soon</h3>
        <Clock aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="Coming soon">
        {soon.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5" title={p.summary}>
            <LogoTile src={p.logo} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-dense font-medium">{p.name}</p>
              <p className="truncate text-xs text-muted-foreground">{CATEGORY_LABEL[p.category]}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
