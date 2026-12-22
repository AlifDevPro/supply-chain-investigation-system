import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ConnectorDiagram } from "./connector-diagram";
import { HERO, WORKSPACE_HREF } from "./content";

/** Faint rounded line art behind the header and hero, as in the reference. */
export function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 hidden h-[220px] md:block">
      <div className="absolute top-0 left-0 h-[185px] w-[28%] rounded-br-[48px] border-r border-b" />
      <div className="absolute top-0 right-0 h-[100px] w-[42%] rounded-bl-[48px] border-b border-l" />
      <div className="absolute top-[99px] right-0 h-[101px] w-[17%] rounded-tl-[48px] rounded-bl-[48px] border-t border-b border-l" />
    </div>
  );
}

export function Hero() {
  return (
    <section id="solution" aria-labelledby="hero-title" className="relative pt-12 pb-16 md:pt-20 md:pb-28">
      <div className="mx-auto max-w-3xl px-5 text-center">
        <h1 id="hero-title" className="font-serif text-[2.5rem] leading-[1.08] font-semibold tracking-tight text-balance md:text-6xl md:leading-[1.05]">
          {HERO.titleLines[0]}
          <br className="hidden sm:block" /> {HERO.titleLines[1]}
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base text-muted-foreground">{HERO.subtitle}</p>
        <div className="mt-8 flex justify-center">
          <Button asChild size="lg" className="h-11 rounded-lg bg-foreground px-6 text-background hover:bg-foreground/85">
            <Link href={WORKSPACE_HREF}>{HERO.cta}</Link>
          </Button>
        </div>
      </div>
      <div className="mt-14 md:mt-16">
        <ConnectorDiagram />
      </div>
    </section>
  );
}
