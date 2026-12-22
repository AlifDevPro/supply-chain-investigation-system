import { Database, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClaimIcon } from "./claim-icon";
import { HERO, HERO_CLAIMS } from "./content";

/* Decorative specks inside the card, as in the reference: [left %, top %]. */
const SPECKS: Array<[number, number]> = [
  [12, 22], [86, 18], [22, 64], [78, 58], [50, 12], [64, 76], [34, 82],
];

function ClaimRow({ claims, faded }: { claims: typeof HERO_CLAIMS; faded?: boolean }) {
  return (
    <ul className={cn("flex flex-wrap justify-center gap-2", faded && "opacity-55")} aria-label={faded ? "Open questions" : "Findings"}>
      {claims.map((c) => (
        <li
          key={c.label}
          className="flex items-center gap-1.5 rounded-full bg-card py-1 pr-3 pl-1 text-xs font-medium shadow-float"
        >
          <ClaimIcon state={c.state} size="sm" />
          <span className="text-foreground/80">{c.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** The product card at the centre of the hero diagram: a question, the claims it produced, and the evidence core. */
export function HeroCard({ className }: { className?: string }) {
  const findings = HERO_CLAIMS.filter((c) => !c.open);
  const open = HERO_CLAIMS.filter((c) => c.open);
  return (
    <figure aria-label="Example investigation" className={cn("relative w-full", className)}>
      <figcaption className="relative z-10 -mx-3 -mb-7 flex items-start gap-2.5 rounded-xl bg-card px-4 py-3 text-left text-dense shadow-float-lg md:-mx-12">
        <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          <span className="text-muted-foreground">Ask: </span>
          <span className="font-medium">{HERO.prompt}</span>
        </span>
      </figcaption>
      <div className="rounded-[20px] bg-card/70 p-1.5 shadow-float-lg">
        <div className="relative overflow-hidden rounded-2xl bg-linear-to-b from-card to-background px-4 pt-12 pb-20">
          <div aria-hidden="true">
            {SPECKS.map(([x, y]) => (
              <span key={`${x}-${y}`} className="absolute size-0.5 rounded-full bg-primary/40" style={{ left: `${x}%`, top: `${y}%` }} />
            ))}
            <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_118%,var(--primary-subtle),transparent_60%)]" />
          </div>
          <div className="relative space-y-2.5">
            <ClaimRow claims={findings} />
            <ClaimRow claims={open} faded />
          </div>
          <div className="absolute inset-x-0 -bottom-14 flex justify-center" aria-hidden="true">
            <div className="relative size-36">
              <span className="absolute inset-0 rounded-full border border-primary/10" />
              <span className="absolute inset-5 rounded-full border border-primary/20" />
              <span className="absolute inset-10 rounded-full border border-primary/30 motion-safe:animate-ping [animation-duration:3.5s]" />
            </div>
          </div>
        </div>
      </div>
      <div
        className="absolute -bottom-5 left-1/2 flex size-11 -translate-x-1/2 items-center justify-center rounded-full bg-card shadow-float-lg"
        aria-hidden="true"
      >
        <Database className="size-5 text-foreground" />
      </div>
    </figure>
  );
}
