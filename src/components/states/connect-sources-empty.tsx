import Link from "next/link";
import { ArrowRight, KeyRound, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SOURCES = [
  { label: "Gmail", logo: "/brands/gmail.svg", y: 34 },
  { label: "Zoho Inventory", logo: "/brands/zoho.svg", y: 96 },
  { label: "Ingest API", logo: "/brands/webhook.svg", y: 158 },
] as const;

const W = 360;
const H = 192;
const HUB_X = 270;

function curve(y: number) {
  return `M64 ${y} C150 ${y} 170 ${H / 2} ${HUB_X - 34} ${H / 2}`;
}

/**
 * Shown wherever a workspace has no data yet. Points at the real ways data enters an organization:
 * an OAuth connection (Gmail, Zoho) or an organization ingest key. Nothing here is sample data.
 */
export function ConnectSourcesEmpty({
  title = "Connect a source to start investigating",
  children,
  canManage = true,
  className,
}: {
  title?: string;
  children?: React.ReactNode;
  /** Managers can connect sources; other roles are told who can. */
  canManage?: boolean;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "grid items-center gap-6 overflow-hidden rounded-2xl bg-card p-6 shadow-float md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:p-8",
        className,
      )}
    >
      <div className="space-y-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">No data yet</p>
        <h2 className="font-serif text-2xl leading-tight font-semibold text-balance">{title}</h2>
        <div className="max-w-prose text-dense text-muted-foreground">
          {children ??
            "Signals arrive from a connected mailbox, your ERP, or the ingest API. Each one is validated, triaged and, when it matters, opened as an investigation with its evidence."}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {canManage ? (
            <>
              <Button asChild>
                <Link href="/integrations">
                  Connect Gmail or Zoho
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/settings#api-keys">
                  <KeyRound aria-hidden="true" />
                  Create an ingest key
                </Link>
              </Button>
            </>
          ) : (
            <p className="text-dense text-muted-foreground">Ask a manager in your organization to connect a source.</p>
          )}
        </div>
      </div>

      <div aria-hidden="true" className="relative mx-auto hidden aspect-[360/192] w-full max-w-[22rem] sm:block">
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" fill="none">
          <g className="stroke-border-strong" strokeWidth="1">
            {SOURCES.slice(1).map((s) => (
              <path key={s.label} d={curve(s.y)} />
            ))}
          </g>
          <g className="stroke-primary flow-line" strokeWidth="1.4">
            <path d={curve(SOURCES[0].y)} />
          </g>
        </svg>
        {SOURCES.map((s) => (
          <div
            key={s.label}
            className="absolute flex -translate-y-1/2 items-center gap-2"
            style={{ left: 0, top: `${(s.y / H) * 100}%` }}
          >
            <span className="flex size-11 items-center justify-center rounded-xl border bg-background shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
              <img src={s.logo} alt="" className={cn("size-6", s.label === "Ingest API" && "dark:invert")} />
            </span>
          </div>
        ))}
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${(HUB_X / W) * 100}%`, top: "50%" }}
        >
          <div className="flex items-center gap-1.5 rounded-full border bg-card py-1 pr-3 pl-1 text-xs font-medium shadow-sm">
            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Search className="size-3.5" />
            </span>
            Investigate
          </div>
        </div>
      </div>
    </section>
  );
}
