import { cn } from "@/lib/utils";

const SIZES = {
  sm: { tile: "size-9 rounded-xl", img: "max-h-5 max-w-6" },
  md: { tile: "size-12 rounded-2xl", img: "max-h-7 max-w-9" },
  lg: { tile: "size-14 rounded-2xl", img: "max-h-8 max-w-10" },
} as const;

/** Brand mark in a white tile. Brand logos are drawn for white backgrounds, so the tile stays white in dark mode. */
export function LogoTile({ src, size = "md", round = false, className }: { src: string; size?: keyof typeof SIZES; round?: boolean; className?: string }) {
  const s = SIZES[size];
  return (
    <span className={cn("flex shrink-0 items-center justify-center border border-black/5 bg-white shadow-xs", s.tile, round && "rounded-full", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
      <img src={src} alt="" className={cn("h-auto w-auto object-contain", s.img)} />
    </span>
  );
}
