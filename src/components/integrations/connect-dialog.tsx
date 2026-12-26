"use client";

import { useState } from "react";
import { ArrowUpRight, Ban, Check, Lock, ShieldCheck } from "lucide-react";
import { InfoHint } from "@/components/common/info-hint";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ZOHO_REGIONS, type ConnectableProviderId, type ProviderDefinition, type ZohoRegion } from "@/lib/integrations/providers/registry";
import { LogoTile } from "./logo-tile";

const VENDOR_SIGN_IN: Record<ConnectableProviderId, string> = { gmail: "Google", zoho_inventory: "Zoho" };

const TRUST = [
  { label: "Read-only", Icon: ShieldCheck },
  { label: "Encrypted tokens", Icon: Lock },
  { label: "Revocable", Icon: Ban },
] as const;

/** What is read and what never happens, then a hand-off to the provider's consent screen. */
export function ConnectDialog({ provider, trigger }: { provider: ProviderDefinition & { id: ConnectableProviderId }; trigger: React.ReactNode }) {
  const [region, setRegion] = useState<ZohoRegion>("com");
  const href =
    provider.id === "zoho_inventory"
      ? `/api/integrations/zoho_inventory/connect?region=${encodeURIComponent(region)}`
      : `/api/integrations/${provider.id}/connect`;

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader className="items-center text-center sm:text-center">
          <LogoTile src={provider.logo} size="lg" />
          <DialogTitle className="mt-2">Connect {provider.name}</DialogTitle>
          <DialogDescription>{provider.summary}</DialogDescription>
          <ul className="mt-1 flex flex-wrap justify-center gap-1.5" aria-label="Access controls">
            {TRUST.map(({ label, Icon }) => (
              <li key={label} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                <Icon aria-hidden="true" className="size-3" />
                {label}
              </li>
            ))}
          </ul>
        </DialogHeader>

        <section aria-labelledby={`${provider.id}-reads`} className="rounded-xl bg-muted/60 p-4">
          <h3 id={`${provider.id}-reads`} className="text-dense font-semibold">
            What we read
          </h3>
          <ul className="mt-2 space-y-1.5">
            {provider.reads.map((r) => (
              <li key={r} className="flex items-center gap-2 text-dense">
                <Check aria-hidden="true" className="size-3.5 shrink-0 text-status-verified" />
                {r}
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">{provider.never}</p>
        </section>

        {provider.id === "zoho_inventory" ? (
          <div className="space-y-3">
            <label className="block space-y-1.5 text-dense">
              <span className="flex items-center gap-1 font-semibold">
                Data center
                <InfoHint label="Zoho data center">Tokens only work with the region your Zoho account signs in at.</InfoHint>
              </span>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as ZohoRegion)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
              >
                {ZOHO_REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="rounded-lg border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
              This connection uses the default Zoho Inventory organization. If you have more than one, set the organization containing your purchase orders as default in Zoho before connecting. Check the selected organization under Details after connecting.
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Reads your inbox, skipping Promotions, Social, Updates and Forums, and only takes in mail about orders, supply or
            shipping; other mail is not stored. The first check looks back 14 days, at most 25 messages. You can limit it to one
            Gmail label after connecting.
          </p>
        )}

        <DialogFooter>
          <Button asChild className="w-full sm:w-auto">
            <a href={href}>
              Continue to {VENDOR_SIGN_IN[provider.id]}
              <ArrowUpRight aria-hidden="true" />
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
