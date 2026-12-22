import { Calculator, Database, FileSearch } from "lucide-react";
import { cn } from "@/lib/utils";
import { HOW } from "./content";
import { SectionHeading } from "./section-heading";

function StepNumber({ n, position }: { n: number; position: "top" | "bottom" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute left-1/2 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border bg-card text-xs font-medium",
        position === "top" ? "-top-3" : "-bottom-3",
      )}
    >
      {n}
    </span>
  );
}

function Tags({ tags }: { tags: string[] }) {
  return (
    <ul className="mt-5 flex flex-wrap justify-center gap-2">
      {tags.map((t) => (
        <li key={t} className="flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs shadow-sm">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
          {t}
        </li>
      ))}
    </ul>
  );
}

export function HowItWorks() {
  const [connect, investigate, decide] = HOW.steps;
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-6 px-4 md:px-8">
      <div className="mx-auto max-w-6xl rounded-[28px] bg-background px-5 py-16 md:px-12 md:py-24">
        <SectionHeading id="how-title" eyebrow={HOW.eyebrow} title={HOW.title} />
        <div className="relative mx-auto mt-14 max-w-4xl">
        <div aria-hidden="true" className="absolute top-[45%] right-[16%] left-[16%] hidden h-px bg-border-strong md:block" />
        <ol className="relative grid gap-8 md:grid-cols-3 md:gap-0">
          <li className="relative rounded-[22px] border border-border-strong bg-background px-5 pt-8 pb-7 text-center md:mr-[-1px] md:rounded-r-none md:border-r-0">
            <StepNumber n={connect!.n} position="top" />
            <h3 className="text-base font-semibold">{connect!.title}</h3>
            <p className="mt-1 text-dense text-muted-foreground">{connect!.body}</p>
            <Tags tags={connect!.tags} />
          </li>
          <li className="relative rounded-[22px] border border-border-strong bg-background px-5 pt-8 pb-8 text-center md:mt-20 md:rounded-[22px]">
            <div aria-hidden="true" className="-mt-16 mb-4 flex justify-center md:-mt-20">
              <div className="flex -space-x-2 rounded-2xl border bg-card p-2 shadow-sm">
                {[Database, FileSearch, Calculator].map((Icon, i) => (
                  <span key={i} className="flex size-10 items-center justify-center rounded-full border bg-card">
                    <Icon className="size-[18px] text-primary" />
                  </span>
                ))}
              </div>
            </div>
            <h3 className="text-base font-semibold">{investigate!.title}</h3>
            <p className="mt-1 text-dense text-muted-foreground">{investigate!.body}</p>
            <StepNumber n={investigate!.n} position="bottom" />
          </li>
          <li className="relative rounded-[22px] border border-border-strong bg-background px-5 pt-8 pb-7 text-center md:ml-[-1px] md:rounded-l-none md:border-l-0">
            <StepNumber n={decide!.n} position="top" />
            <h3 className="text-base font-semibold">{decide!.title}</h3>
            <p className="mt-1 text-dense text-muted-foreground">{decide!.body}</p>
            <Tags tags={decide!.tags} />
          </li>
        </ol>
        </div>
      </div>
    </section>
  );
}
