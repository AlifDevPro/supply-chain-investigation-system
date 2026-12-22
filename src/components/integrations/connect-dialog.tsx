"use client";

import { useActionState, useState } from "react";
import { ArrowUpRight, Ban, Check, ExternalLink, KeyRound, Lock, RotateCcw, Settings2, ShieldCheck } from "lucide-react";
import { removeOAuthApp, saveOAuthApp, type IntegrationActionState } from "@/app/(workspace)/integrations/actions";
import { CopyField } from "@/components/common/copy-field";
import { InfoHint } from "@/components/common/info-hint";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ZOHO_REGIONS, type ConnectableProviderId, type ProviderDefinition, type ZohoRegion } from "@/lib/integrations/providers/registry";
import { useOrigin } from "@/lib/hooks/use-origin";
import { cn } from "@/lib/utils";
import type { OwnAppView } from "./types";

const IDLE: IntegrationActionState = { status: "idle" };

const SCOPES: Record<ConnectableProviderId, string[]> = {
  gmail: ["gmail.readonly"],
  zoho_inventory: ["ZohoInventory.purchaseorders.READ", "ZohoInventory.items.READ", "ZohoInventory.contacts.READ", "ZohoInventory.settings.READ"],
};

const VENDOR_SIGN_IN: Record<ConnectableProviderId, string> = { gmail: "Google", zoho_inventory: "Zoho" };

const CONSOLE: Record<ConnectableProviderId, { href: string; label: string; steps: string[]; note: string }> = {
  gmail: {
    href: "https://console.cloud.google.com/apis/credentials",
    label: "Google Cloud console",
    steps: ["Enable the Gmail API", "Create an OAuth client ID (Web application)", "Add the redirect URI below"],
    note: "Until Google verifies your app, only the test users you add on its consent screen can connect.",
  },
  zoho_inventory: {
    href: "https://api-console.zoho.com/",
    label: "Zoho API console",
    steps: ["Add a Server-based application", "Add the redirect URI below", "Enable multi-DC if you use another region"],
    note: "Create the app in the same Zoho data center you sign in to, or enable multi-DC for it.",
  },
};

function Chip({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "good" | "mono" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs",
        tone === "good" && "bg-status-verified/10 text-status-verified",
        tone === "muted" && "bg-muted text-muted-foreground",
        tone === "mono" && "border bg-background font-mono text-[11px] text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function Feedback({ state }: { state: IntegrationActionState }) {
  if (state.status === "error") {
    return (
      <p role="alert" className="text-xs text-status-conflicted">
        {state.message}
      </p>
    );
  }
  if (state.status === "done") {
    return (
      <p role="status" className="flex items-center gap-1 text-xs text-status-verified">
        <Check aria-hidden="true" className="size-3.5" />
        {state.message}
      </p>
    );
  }
  return null;
}

function OwnAppPanel({ provider, ownApp }: { provider: ConnectableProviderId; ownApp: OwnAppView | null }) {
  const [saveState, save, saving] = useActionState(saveOAuthApp, IDLE);
  const [removeState, remove, removing] = useActionState(removeOAuthApp, IDLE);
  const origin = useOrigin();
  const guide = CONSOLE[provider];

  return (
    <div className="space-y-4 rounded-xl border bg-background/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-dense font-semibold">
          <Settings2 aria-hidden="true" className="size-4 text-primary" />
          Your own OAuth app
        </h3>
        <InfoHint label="Own OAuth app">{guide.note} The secret is encrypted on the server and never shown again.</InfoHint>
      </div>

      <ol className="space-y-1.5 text-dense">
        {guide.steps.map((step, i) => (
          <li key={step} className="flex items-center gap-2">
            <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 font-mono text-[11px] text-primary">
              {i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
      <a href={guide.href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
        Open {guide.label}
        <ExternalLink aria-hidden="true" className="size-3" />
      </a>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Redirect URI</p>
        <CopyField value={origin ? `${origin}/api/integrations/${provider}/callback` : `/api/integrations/${provider}/callback`} label="Redirect URI" />
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Scopes</p>
        <div className="flex flex-wrap gap-1.5">
          {SCOPES[provider].map((s) => (
            <Chip key={s} tone="mono">
              {s}
            </Chip>
          ))}
        </div>
      </div>

      <form action={save} className="space-y-2.5">
        <input type="hidden" name="provider" value={provider} />
        <label className="block space-y-1 text-dense">
          <span className="font-medium">Client ID</span>
          <Input name="clientId" required minLength={10} maxLength={200} autoComplete="off" spellCheck={false} placeholder={ownApp ? `Saved ${ownApp.clientIdHint}` : undefined} />
        </label>
        <label className="block space-y-1 text-dense">
          <span className="font-medium">Client secret</span>
          <Input name="clientSecret" type="password" required minLength={10} maxLength={400} autoComplete="off" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={saving}>
            <Lock aria-hidden="true" />
            {saving ? "Saving…" : ownApp ? "Replace app" : "Save app"}
          </Button>
          <Feedback state={saveState} />
        </div>
      </form>

      {ownApp ? (
        <form action={remove} className="flex flex-wrap items-center gap-2 border-t pt-3">
          <input type="hidden" name="provider" value={provider} />
          <Button type="submit" size="sm" variant="ghost" disabled={removing || ownApp.inUse > 0}>
            <RotateCcw aria-hidden="true" />
            {removing ? "Removing…" : "Remove app"}
          </Button>
          {ownApp.inUse > 0 ? <span className="text-xs text-muted-foreground">In use by {ownApp.inUse} connection(s)</span> : null}
          <Feedback state={removeState} />
        </form>
      ) : null}
    </div>
  );
}

/** Shows what is read and which OAuth app is used, then hands off to the provider's consent screen. */
export function ConnectDialog({
  provider,
  platform,
  ownApp,
  trigger,
}: {
  provider: ProviderDefinition & { id: ConnectableProviderId };
  platform: boolean;
  ownApp: OwnAppView | null;
  trigger: React.ReactNode;
}) {
  const [region, setRegion] = useState<ZohoRegion>("com");
  const ready = ownApp !== null || platform;
  const [showOwn, setShowOwn] = useState(!ready);
  const href =
    provider.id === "zoho_inventory"
      ? `/api/integrations/zoho_inventory/connect?region=${encodeURIComponent(region)}`
      : `/api/integrations/${provider.id}/connect`;
  const vendor = VENDOR_SIGN_IN[provider.id];

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl border bg-background shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
              <img src={provider.logo} alt="" className="size-6" />
            </span>
            <div className="min-w-0">
              <DialogTitle>Connect {provider.name}</DialogTitle>
              <DialogDescription>{provider.vendor}</DialogDescription>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip tone="good">
              <ShieldCheck aria-hidden="true" className="size-3" />
              Read-only
            </Chip>
            <Chip>
              <Lock aria-hidden="true" className="size-3" />
              Encrypted tokens
            </Chip>
            <Chip>
              <Ban aria-hidden="true" className="size-3" />
              Revocable
            </Chip>
          </div>
        </DialogHeader>

        <section aria-labelledby={`${provider.id}-reads`} className="space-y-2">
          <h3 id={`${provider.id}-reads`} className="flex items-center gap-1.5 text-dense font-semibold">
            <KeyRound aria-hidden="true" className="size-3.5 text-primary" />
            Access
            <InfoHint label="What never happens">{provider.never}</InfoHint>
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {provider.reads.map((r) => (
              <li key={r}>
                <Chip>{r}</Chip>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="OAuth app" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2.5">
          <span className="flex items-center gap-2 text-dense">
            <span className="text-muted-foreground">App</span>
            {ownApp ? (
              <Chip tone="good">Your app {ownApp.clientIdHint}</Chip>
            ) : platform ? (
              <Chip tone="good">Platform app</Chip>
            ) : (
              <Chip>Not set up</Chip>
            )}
          </span>
          <Button type="button" variant="ghost" size="sm" aria-expanded={showOwn} onClick={() => setShowOwn((v) => !v)}>
            <Settings2 aria-hidden="true" />
            {ownApp ? "Manage your app" : "Use your own app"}
          </Button>
        </section>

        {showOwn ? <OwnAppPanel provider={provider.id} ownApp={ownApp} /> : null}

        {provider.id === "zoho_inventory" ? (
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
        ) : null}

        <DialogFooter className="items-center">
          {provider.id === "gmail" ? (
            <span className="mr-auto flex items-center gap-1 text-xs text-muted-foreground">
              Label <Chip tone="mono">Suppliers</Chip>
              <InfoHint label="Gmail label">The first sync looks back 14 days, at most 25 messages. You can change the label after connecting.</InfoHint>
            </span>
          ) : null}
          {ready ? (
            <Button asChild>
              <a href={href}>
                Continue to {vendor}
                <ArrowUpRight aria-hidden="true" />
              </a>
            </Button>
          ) : (
            <Button disabled>Save an app to continue</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
