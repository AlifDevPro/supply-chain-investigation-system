import Link from "next/link";
import { Button } from "@/components/ui/button";
import { GETTING_STARTED, WORKSPACE_HREF } from "./content";
import { SectionHeading } from "./section-heading";

export function GettingStarted() {
  return (
    <section aria-labelledby="start-title" className="px-4 pt-28 pb-28 md:px-8 md:pt-40 md:pb-36">
      <SectionHeading id="start-title" title={GETTING_STARTED.title} subtitle={GETTING_STARTED.subtitle} />
      <ol className="mx-auto mt-16 grid max-w-5xl gap-6 md:grid-cols-3">
        {GETTING_STARTED.steps.map((s) => (
          <li key={s.n} className="rounded-[22px] border bg-card p-6">
            <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-primary-subtle text-sm font-semibold text-primary-subtle-foreground">
              {s.n}
            </span>
            <h3 className="mt-4 text-base font-semibold">{s.title}</h3>
            <p className="mt-1.5 text-dense text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-10 flex flex-wrap justify-center gap-3">
        <Button asChild size="lg" className="h-11 rounded-lg bg-foreground px-6 text-background hover:bg-foreground/85">
          <Link href={WORKSPACE_HREF}>{GETTING_STARTED.primary}</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-11 rounded-lg px-6">
          <a href={GETTING_STARTED.secondary.href}>{GETTING_STARTED.secondary.label}</a>
        </Button>
      </div>
    </section>
  );
}
