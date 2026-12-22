import { ArrowDown, Link2, RefreshCw } from "lucide-react";
import { HERO_INPUTS, HERO_OUTPUTS, type Node } from "./content";
import { HeroCard } from "./hero-card";

/* Coordinates share one 1200 x 320 space: SVG paths use it directly, HTML nodes use the same values as percentages. */
const W = 1200;
const H = 320;
const MID = H / 2;
const CONNECT_X = 330;
const SYNC_X = 870;
const IN_Y = [32, 96, 160, 224, 288];
const IN_X = [120, 205, 95, 190, 130];
const OUT_Y = [52, 124, 196, 268];
const OUT_X = 1090;

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function inputPath(y: number) {
  return `M0 ${y} H230 C285 ${y} 270 ${MID} ${CONNECT_X - 40} ${MID}`;
}
function outputPath(y: number) {
  return `M${SYNC_X + 40} ${MID} C${SYNC_X + 110} ${MID} ${SYNC_X + 80} ${y} ${SYNC_X + 140} ${y} H${W}`;
}

function Bubble({ node, x, y }: { node: Node; x: number; y: number }) {
  return (
    <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: pct(x, W), top: pct(y, H) }}>
      <div className="relative flex size-10 items-center justify-center rounded-full border bg-card shadow-sm">
        <node.Icon aria-hidden="true" className="size-[18px] text-foreground/80" />
        <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded bg-card/90 px-1 text-xs whitespace-nowrap text-muted-foreground">
          {node.label}
        </span>
      </div>
    </div>
  );
}

function Hub({ x, label, Icon }: { x: number; label: string; Icon: typeof Link2 }) {
  return (
    <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: pct(x, W), top: "50%" }}>
      <div className="flex items-center gap-1.5 rounded-full border bg-card py-1 pr-3 pl-1 text-xs font-medium shadow-sm">
        <span className="flex size-5 items-center justify-center rounded-full bg-foreground text-background">
          <Icon aria-hidden="true" className="size-3" />
        </span>
        {label}
      </div>
    </div>
  );
}

export function ConnectorDiagram() {
  return (
    <div className="relative">
      <p className="sr-only">
        Signals from {HERO_INPUTS.map((n) => n.label).join(", ")} are connected into one investigation, and the result is
        synced to {HERO_OUTPUTS.map((n) => n.label).join(", ")}.
      </p>

      {/* Desktop: fan-in, card, fan-out */}
      <div className="relative mx-auto hidden h-[320px] w-full max-w-[1400px] md:block">
        <div aria-hidden="true" className="absolute inset-0">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
            <g className="stroke-border-strong" strokeWidth="1">
              {IN_Y.map((y) => (
                <path key={`in-${y}`} d={inputPath(y)} vectorEffect="non-scaling-stroke" />
              ))}
              {OUT_Y.map((y) => (
                <path key={`out-${y}`} d={outputPath(y)} vectorEffect="non-scaling-stroke" />
              ))}
              <path d={`M${CONNECT_X + 40} ${MID} H440`} vectorEffect="non-scaling-stroke" />
              <path d={`M760 ${MID} H${SYNC_X - 40}`} vectorEffect="non-scaling-stroke" />
            </g>
            <g className="stroke-primary flow-line" strokeWidth="1.25">
              <path d={inputPath(IN_Y[1]!)} vectorEffect="non-scaling-stroke" />
              <path d={outputPath(OUT_Y[2]!)} vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
          {HERO_INPUTS.map((n, i) => (
            <Bubble key={n.label} node={n} x={IN_X[i]!} y={IN_Y[i]!} />
          ))}
          {HERO_OUTPUTS.map((n, i) => (
            <Bubble key={n.label} node={n} x={OUT_X} y={OUT_Y[i]!} />
          ))}
          <Hub x={CONNECT_X} label="Connect" Icon={Link2} />
          <Hub x={SYNC_X} label="Sync" Icon={RefreshCw} />
        </div>
        <div className="absolute top-1/2 left-1/2 w-[min(26rem,31%)] -translate-x-1/2 -translate-y-1/2">
          <HeroCard />
        </div>
      </div>

      {/* Mobile: inputs, investigation, outputs */}
      <div className="mx-auto flex max-w-md flex-col items-center gap-5 px-5 md:hidden">
        <NodeList title="Inputs" nodes={HERO_INPUTS} />
        <ArrowDown aria-hidden="true" className="size-4 text-muted-foreground" />
        <HeroCard className="mb-6" />
        <ArrowDown aria-hidden="true" className="size-4 text-muted-foreground" />
        <NodeList title="Outputs" nodes={HERO_OUTPUTS} />
      </div>
    </div>
  );
}

function NodeList({ title, nodes }: { title: string; nodes: Node[] }) {
  return (
    <div className="w-full text-center" aria-hidden="true">
      <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</div>
      <ul className="flex flex-wrap justify-center gap-2">
        {nodes.map((n) => (
          <li key={n.label} className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs shadow-sm">
            <n.Icon aria-hidden="true" className="size-3.5 text-foreground/70" />
            {n.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
