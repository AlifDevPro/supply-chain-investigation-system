import { Mail, Search, Sparkles } from "lucide-react";
import { PROVIDERS, type ProviderId } from "@/lib/integrations/providers/registry";
import { cn } from "@/lib/utils";

const W = 760;
const H = 260;
const CONNECT_X = 250;
const HUB_X = 380;

const LEFT: Array<{ id: ProviderId; x: number; y: number }> = [
  { id: "gmail", x: 40, y: 40 },
  { id: "outlook", x: 120, y: 92 },
  { id: "zoho_inventory", x: 40, y: 150 },
  { id: "sap", x: 120, y: 210 },
];
const RIGHT = [
  { label: "Evidence", y: 60 },
  { label: "Impact", y: 130 },
  { label: "Review", y: 200 },
];

const toConnect = (x: number, y: number) => `M${x + 22} ${y} C${x + 110} ${y} ${CONNECT_X - 80} ${H / 2} ${CONNECT_X - 34} ${H / 2}`;
const toOutcome = (y: number) => `M${HUB_X + 150} ${H / 2} C${HUB_X + 220} ${H / 2} ${HUB_X + 210} ${y} ${W - 120} ${y}`;

/**
 * Integrations hero in the reference style: sources on the left flow through "Connect" into the workspace.
 * Live lines are drawn only for providers this organization has actually connected; the rest stay dashed.
 */
export function IntegrationsHero({
  connectedProviders,
  connectionCount,
  signalCount,
}: {
  connectedProviders: readonly ProviderId[];
  connectionCount: number;
  signalCount: string;
}) {
  const live = new Set(connectedProviders);
  return (
    <section aria-labelledby="integrations-hero-title" className="relative overflow-hidden rounded-2xl bg-card px-5 pt-7 pb-5 shadow-float md:px-8 md:pt-8">
      <div className="mx-auto max-w-2xl text-center">
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-spark">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Sources
        </p>
        <h2 id="integrations-hero-title" className="mt-2 font-serif text-3xl leading-tight font-semibold tracking-tight text-balance md:text-4xl">
          Connect your mailbox and ERP
        </h2>
      </div>

      <div aria-hidden="true" className="relative mx-auto mt-6 hidden aspect-[760/260] w-full max-w-4xl md:block">
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" fill="none">
          <g strokeWidth="1">
            {LEFT.map((n) => (
              <path
                key={n.id}
                d={toConnect(n.x, n.y)}
                className={live.has(n.id) ? "stroke-transparent" : "stroke-border-strong"}
                strokeDasharray={live.has(n.id) ? undefined : "3 5"}
              />
            ))}
            <path d={`M${CONNECT_X + 34} ${H / 2} L${HUB_X - 10} ${H / 2}`} className="stroke-border-strong" />
            {RIGHT.map((n) => (
              <path key={n.label} d={toOutcome(n.y)} className="stroke-border-strong" />
            ))}
          </g>
          <g className="flow-line stroke-primary" strokeWidth="1.4">
            {LEFT.filter((n) => live.has(n.id)).map((n) => (
              <path key={n.id} d={toConnect(n.x, n.y)} />
            ))}
          </g>
        </svg>

        {LEFT.map((n) => {
          const provider = PROVIDERS.find((p) => p.id === n.id)!;
          return (
            <span
              key={n.id}
              className={cn(
                "absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-background shadow-sm",
                !live.has(n.id) && provider.status === "coming_soon" && "opacity-60",
              )}
              style={{ left: `${(n.x / W) * 100}%`, top: `${(n.y / H) * 100}%` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
              <img src={provider.logo} alt="" className="size-5" />
            </span>
          );
        })}

        <span
          className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border bg-card py-1 pr-3 pl-1 text-xs font-medium shadow-sm"
          style={{ left: `${(CONNECT_X / W) * 100}%`, top: "50%" }}
        >
          <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Mail className="size-3" />
          </span>
          Connect
        </span>

        <div
          className="absolute w-[30%] -translate-y-1/2 rounded-xl border bg-card p-3 shadow-float"
          style={{ left: `${((HUB_X - 10) / W) * 100}%`, top: "50%" }}
        >
          <div className="flex items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs">
            <Search className="size-3.5 text-spark" />
            <span className="truncate text-muted-foreground">Investigation workspace</span>
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-muted px-2 py-1.5">
              <dt className="text-[11px] text-muted-foreground">Connected</dt>
              <dd className="num text-base font-semibold">{connectionCount}</dd>
            </div>
            <div className="rounded-lg bg-muted px-2 py-1.5">
              <dt className="text-[11px] text-muted-foreground">Signals stored</dt>
              <dd className="num text-base font-semibold">{signalCount}</dd>
            </div>
          </dl>
        </div>

        {RIGHT.map((n) => (
          <span
            key={n.label}
            className="absolute flex -translate-y-1/2 items-center rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm"
            style={{ left: `${((W - 120) / W) * 100}%`, top: `${(n.y / H) * 100}%` }}
          >
            {n.label}
          </span>
        ))}
      </div>
    </section>
  );
}
