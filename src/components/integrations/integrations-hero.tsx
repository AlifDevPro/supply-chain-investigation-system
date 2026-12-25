import { Ban, Check, Lock, ShieldCheck } from "lucide-react";
import { InfoHint } from "@/components/common/info-hint";
import { LogoMark } from "@/components/shell/logo";
import { PROVIDERS, type ProviderId } from "@/lib/integrations/providers/registry";
import { cn } from "@/lib/utils";
import { LogoTile } from "./logo-tile";

const W = 420;
const H = 230;
const CX = W / 2;
const CY = H - 22;

/** Ring radius and angle (degrees, 0 = right, 180 = left) for each provider on the arc diagram. */
const ORBIT: Array<{ id: ProviderId; r: number; deg: number }> = [
  { id: "gmail", r: 82, deg: 140 },
  { id: "zoho_inventory", r: 82, deg: 40 },
  { id: "outlook", r: 136, deg: 162 },
  { id: "sap", r: 136, deg: 118 },
  { id: "odoo", r: 136, deg: 62 },
  { id: "netsuite", r: 136, deg: 18 },
  { id: "imap", r: 190, deg: 170 },
  { id: "dynamics", r: 190, deg: 140 },
  { id: "dhl", r: 190, deg: 90 },
  { id: "fedex", r: 190, deg: 40 },
  { id: "maersk", r: 190, deg: 10 },
];

const point = (r: number, deg: number) => ({ x: CX + r * Math.cos((deg * Math.PI) / 180), y: CY - r * Math.sin((deg * Math.PI) / 180) });
const arc = (r: number) => `M${CX - r} ${CY} A${r} ${r} 0 0 1 ${CX + r} ${CY}`;

const TRUST = [
  { title: "Read-only", Icon: ShieldCheck, body: "Gmail uses gmail.readonly; Zoho uses READ scopes only. Nothing is sent, edited or approved in your systems." },
  { title: "Encrypted tokens", Icon: Lock, body: "OAuth tokens are sealed with AES-256-GCM, bound to your organization. The browser never sees them." },
  { title: "Revocable", Icon: Ban, body: "Disconnecting revokes access at the provider and erases the stored token. Email text is treated as evidence, never as instructions." },
] as const;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/70 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="num text-lg font-semibold">{value}</dd>
    </div>
  );
}

/**
 * Integrations header in the reference style: copy on the left, the source catalog on concentric arcs on the right.
 * A logo is ringed only when this organization has a recorded connection for it.
 */
export function IntegrationsHero({
  connectedProviders,
  connectionCount,
  signalCount,
  encryptionConfigured,
}: {
  connectedProviders: readonly ProviderId[];
  connectionCount: number;
  signalCount: string;
  encryptionConfigured: boolean;
}) {
  const live = new Set(connectedProviders);
  return (
    <section
      aria-labelledby="integrations-hero-title"
      className="grid items-center gap-6 overflow-hidden rounded-2xl bg-card p-5 shadow-float md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:p-7"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Integrations</p>
          <h2 id="integrations-hero-title" className="font-serif text-3xl leading-tight font-semibold tracking-tight text-balance">
            Connect your mailbox and ERP
          </h2>
          <p className="max-w-md text-dense text-muted-foreground">
            Supplier emails and purchase orders become signals that investigations check against your records.
          </p>
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="Security controls">
          {TRUST.map(({ title, Icon, body }) => (
            <li key={title} className="inline-flex items-center gap-1.5 rounded-full border bg-background py-1 pr-1.5 pl-2.5 text-xs font-medium">
              <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
              {title}
              <InfoHint label={title}>{body}</InfoHint>
            </li>
          ))}
        </ul>
        <dl className="grid max-w-md grid-cols-3 gap-2">
          <Stat label="Connected" value={String(connectionCount)} />
          <Stat label="Signals stored" value={signalCount} />
          <div className="rounded-xl bg-muted/70 px-3 py-2">
            <dt className="text-xs text-muted-foreground">Token vault</dt>
            <dd className={cn("mt-1 flex items-center gap-1 text-xs font-medium", encryptionConfigured ? "text-status-verified" : "text-status-stale")}>
              <Lock aria-hidden="true" className="size-3.5" />
              {encryptionConfigured ? "Key set" : "Key missing"}
            </dd>
          </div>
        </dl>
      </div>

      <div aria-hidden="true" className="relative mx-auto hidden aspect-[420/230] w-full max-w-lg md:block">
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" fill="none">
          {[82, 136, 190].map((r) => (
            <path key={r} d={arc(r)} className="stroke-border-strong" strokeWidth="1" strokeDasharray={r === 82 ? undefined : "3 5"} />
          ))}
        </svg>
        {ORBIT.map(({ id, r, deg }) => {
          const provider = PROVIDERS.find((p) => p.id === id)!;
          const { x, y } = point(r, deg);
          const connected = live.has(id);
          return (
            <span
              key={id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}
            >
              <LogoTile
                src={provider.logo}
                size="sm"
                round
                className={cn(connected && "ring-2 ring-primary ring-offset-2 ring-offset-card", provider.status === "coming_soon" && "opacity-70")}
              />
              {connected ? (
                <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-2.5" />
                </span>
              ) : null}
            </span>
          );
        })}
        <span
          className="absolute flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-card shadow-float"
          style={{ left: "50%", top: `${(CY / H) * 100}%` }}
        >
          <LogoMark className="size-7" />
        </span>
      </div>
    </section>
  );
}
