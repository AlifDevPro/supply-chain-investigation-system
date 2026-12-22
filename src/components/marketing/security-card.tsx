import { Check } from "lucide-react";
import { SECURITY } from "./content";

export function SecurityCard() {
  const { SealIcon, seal } = SECURITY;
  return (
    <section id="security" aria-labelledby="security-title" className="scroll-mt-6 px-4 pt-24 md:px-8 md:pt-36">
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 overflow-hidden rounded-[28px] border border-primary/15 bg-primary-subtle px-6 py-14 md:grid-cols-[1fr_auto] md:px-16 md:py-20">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 right-[18%] size-[420px] rounded-full border border-primary/15" />
          <div className="absolute -bottom-40 right-[30%] size-[520px] rounded-full border border-primary/10" />
        </div>
        <div className="relative max-w-xl">
          <h2 id="security-title" className="font-serif text-3xl font-semibold tracking-tight md:text-[2.25rem]">
            {SECURITY.title}
          </h2>
          <p className="mt-4 text-sm text-foreground/80">{SECURITY.body}</p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {SECURITY.points.map((p) => (
              <li key={p} className="flex items-center gap-1.5 rounded-full border border-primary/20 bg-card/70 px-3 py-1 text-xs">
                <Check aria-hidden="true" className="size-3.5 text-primary" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative mx-auto flex size-40 items-center justify-center rounded-full border-[6px] border-card bg-primary text-primary-foreground shadow-lg md:size-44">
          <div className="absolute inset-2 rounded-full border border-primary-foreground/30" aria-hidden="true" />
          <div className="relative flex flex-col items-center text-center">
            <SealIcon aria-hidden="true" className="size-7" />
            <span className="mt-1 text-base leading-tight font-semibold">
              {seal.line1}
              <br />
              {seal.line2}
            </span>
            <span className="mt-1 max-w-[8.5rem] text-xs leading-tight opacity-85">{seal.caption}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
