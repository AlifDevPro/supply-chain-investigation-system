import { Sparkles, Table2 } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import type { ClaimState } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ClaimIcon } from "./claim-icon";
import { BENTO, HERO_INPUTS, SOURCES } from "./content";
import { SectionHeading } from "./section-heading";

function Card({ className, title, body, children }: { className?: string; title: string; body: string; children: React.ReactNode }) {
  return (
    <article className={cn("flex flex-col overflow-hidden rounded-[24px] bg-background", className)}>
      <div className="relative h-60 overflow-hidden" aria-hidden="true">
        {children}
      </div>
      <div className="px-6 pt-2 pb-7 md:px-7">
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="mt-2 max-w-md text-dense text-muted-foreground">{body}</p>
      </div>
    </article>
  );
}

const FLOAT = "shadow-float";

/* Icons sit on the rings at fixed angles: [ring radius %, angle degrees]. */
const RING_SPOTS: Array<[number, number]> = [
  [44, 200], [44, 235], [44, 305], [44, 340], [30, 215], [30, 270], [30, 325], [44, 270],
];

function StackRings() {
  const icons = [...SOURCES.items, ...HERO_INPUTS].slice(0, RING_SPOTS.length);
  return (
    <div className="absolute inset-x-0 top-0 mx-auto aspect-square w-[400px] max-w-[130%]">
      {[16, 30, 44, 58].map((r) => (
        <span key={r} className="absolute top-1/2 left-1/2 rounded-full border border-primary/20" style={{ width: `${r * 2}%`, height: `${r * 2}%`, transform: "translate(-50%,-50%)" }} />
      ))}
      {icons.map(({ label, Icon }, i) => {
        const [r, a] = RING_SPOTS[i]!;
        const x = 50 + r * Math.cos((a * Math.PI) / 180);
        const y = 50 + r * Math.sin((a * Math.PI) / 180);
        return (
          <span
            key={label}
            className={cn("absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-card", FLOAT)}
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <Icon className="size-4 text-foreground/75" />
          </span>
        );
      })}
      <span className="absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-card shadow-float-lg">
        <LogoMark className="size-8" />
      </span>
    </div>
  );
}

function EvidenceCards() {
  return (
    <div className="absolute inset-x-6 top-10 grid grid-cols-3 gap-3 md:inset-x-8">
      {BENTO.evidenceRecords.map((r, i) => (
        <div key={r.record} className={cn("rounded-xl bg-card p-3", FLOAT, i === 1 && "translate-y-2")}>
          <div className="text-xs font-semibold">{r.system}</div>
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-1.5 rounded-md bg-background px-2 py-1 font-mono text-xs">
              <Table2 className="size-3 text-muted-foreground" />
              {r.record}
            </div>
            <div className="truncate rounded-md bg-background px-2 py-1 font-mono text-xs text-muted-foreground">{r.field}</div>
            <div className="h-1.5 w-2/3 rounded-full bg-border" />
            <div className="h-1.5 w-1/2 rounded-full bg-border" />
          </div>
        </div>
      ))}
    </div>
  );
}

const UNCERTAIN: Array<{ text: string; state: ClaimState; offset: string; faded?: boolean }> = [
  { text: "Supplier says shipment leaves Friday", state: "reported", offset: "ml-6", faded: true },
  { text: "Carrier ETA disagrees with supplier date", state: "conflicted", offset: "ml-10" },
  { text: "PO-77120 quantity matches ERP", state: "verified", offset: "ml-20" },
  { text: "Reservation for PRD-5530 not found", state: "unknown", offset: "ml-10", faded: true },
];

function UncertaintyStack() {
  return (
    <div className="absolute inset-x-0 top-5 space-y-3 pr-6">
      {UNCERTAIN.map((u) => (
        <div
          key={u.text}
          className={cn(
            "flex w-fit max-w-[90%] items-center gap-3 rounded-xl bg-card py-2.5 pr-4 pl-3 text-dense",
            FLOAT,
            u.offset,
            u.faded && "opacity-50",
          )}
        >
          <Sparkles className="size-4 shrink-0 text-primary/80" />
          <span className="truncate text-foreground/85">{u.text}</span>
          <ClaimIcon state={u.state} size="sm" />
        </div>
      ))}
    </div>
  );
}

/* Specks scattered around the pipeline cloud: [left %, top %]. */
const CLOUD_SPECKS: Array<[number, number]> = [
  [8, 30], [16, 78], [30, 14], [70, 12], [88, 36], [92, 72], [50, 90], [60, 24],
];

function EventPipeline() {
  return (
    <div className="absolute inset-0">
      {CLOUD_SPECKS.map(([x, y]) => (
        <span key={`${x}-${y}`} className="absolute size-1 rounded-full bg-primary/35" style={{ left: `${x}%`, top: `${y}%` }} />
      ))}
      <div className="absolute inset-x-6 top-10 bottom-6 rounded-[999px] border border-primary/30 bg-linear-to-b from-primary-subtle/60 to-transparent" />
      <ol className="absolute inset-x-6 top-10 bottom-6 flex items-center justify-center">
        {BENTO.stageIcons.map(({ label, Icon }, i) => (
          <li key={label} className="flex items-center">
            {i > 0 ? <span className="h-px w-3 bg-primary/35 sm:w-4" /> : null}
            <span
              className={cn(
                "flex size-10 items-center justify-center rounded-full",
                i === BENTO.stageIcons.length - 1
                  ? "bg-linear-to-br from-primary to-primary/70 text-primary-foreground"
                  : cn("bg-card text-primary", FLOAT),
              )}
            >
              <Icon className="size-4" strokeWidth={2.25} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function BentoGrid() {
  const { cards } = BENTO;
  return (
    <section aria-labelledby="bento-title" className="px-4 pt-24 md:px-8 md:pt-40">
      <SectionHeading
        id="bento-title"
        eyebrow={BENTO.eyebrow}
        title={
          <>
            {BENTO.title[0]}
            <br /> {BENTO.title[1]}
          </>
        }
        subtitle={BENTO.subtitle}
      />
      <div className="mx-auto mt-16 grid max-w-6xl gap-6 md:grid-cols-5">
        <Card className="md:col-span-2" title={cards.stack.title} body={cards.stack.body}>
          <StackRings />
        </Card>
        <Card className="md:col-span-3" title={cards.evidence.title} body={cards.evidence.body}>
          <EvidenceCards />
        </Card>
        <Card className="md:col-span-3" title={cards.uncertainty.title} body={cards.uncertainty.body}>
          <UncertaintyStack />
        </Card>
        <Card className="md:col-span-2" title={cards.events.title} body={cards.events.body}>
          <EventPipeline />
        </Card>
      </div>
    </section>
  );
}
