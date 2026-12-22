import { FlaskConical, Sparkles } from "lucide-react";
import { CLAIM_STATE_LABEL } from "@/components/status/claim-state-badge";
import { ClaimIcon } from "./claim-icon";
import { AI } from "./content";

const MAX = Math.max(...AI.chart.map((d) => d.value));

/**
 * Always rendered with the dark token set (the `dark` class re-scopes the CSS variables),
 * matching the reference's dark feature band in both themes.
 */
export function AiSection() {
  return (
    <section id="ai" aria-labelledby="ai-title" className="scroll-mt-6 px-4 pt-6 md:px-8">
      <div className="dark relative mx-auto max-w-6xl overflow-hidden rounded-[28px] bg-background px-5 pt-16 pb-20 text-foreground md:px-12 md:pt-24 md:pb-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,var(--primary-subtle),transparent_55%)]"
        />
        <div className="relative mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
            {AI.eyebrow}
          </p>
          <h2 id="ai-title" className="mt-3 font-serif text-3xl leading-tight font-semibold tracking-tight md:text-[2.5rem]">
            {AI.title}
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-sm text-muted-foreground">{AI.body}</p>
        </div>

        <div className="relative mx-auto mt-10 max-w-xl">
          <div className="flex items-start gap-2.5 rounded-xl border border-border-strong bg-card px-4 py-3 text-left text-dense shadow-[0_0_0_4px_var(--primary-subtle)]">
            <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>{AI.prompt}</span>
          </div>
          <div className="mt-5 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
              <FlaskConical aria-hidden="true" className="size-3.5" />
              {AI.status}
            </span>
          </div>
        </div>

        <div className="relative mx-auto mt-8 grid max-w-4xl gap-4 lg:block lg:h-[340px]">
          <div className="rounded-xl border bg-card lg:absolute lg:top-0 lg:left-1/2 lg:z-10 lg:w-[400px] lg:-translate-x-1/2 lg:shadow-xl">
            <table className="w-full text-left text-dense">
              <caption className="sr-only">Claims extracted for the example and their verification state</caption>
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Claim
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    State
                  </th>
                </tr>
              </thead>
              <tbody>
                {AI.claims.map((c) => (
                  <tr key={c.claim} className="border-b last:border-0">
                    <td className="px-4 py-2.5">{c.claim}</td>
                    <td className="px-4 py-2">
                      <span className="flex items-center gap-2 text-xs text-muted-foreground" aria-hidden="true">
                        <ClaimIcon state={c.state} size="sm" />
                        {CLAIM_STATE_LABEL[c.state]}
                      </span>
                      <span className="sr-only">{CLAIM_STATE_LABEL[c.state]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <figure className="rounded-xl border border-primary/30 bg-primary-subtle p-4 lg:absolute lg:top-28 lg:right-0 lg:w-[260px]">
            <figcaption className="mb-2 text-xs text-primary-subtle-foreground">Deterministic calculation</figcaption>
            <pre className="font-mono text-xs leading-5 whitespace-pre-wrap text-foreground">{AI.calc.join("\n")}</pre>
          </figure>

          <figure className="rounded-xl border bg-muted p-4 shadow-lg lg:absolute lg:bottom-0 lg:left-0 lg:w-[260px]">
            <figcaption className="text-xs font-medium">{AI.chartTitle}</figcaption>
            <ul className="mt-3 flex h-28 items-end gap-3">
              {AI.chart.map((d) => (
                <li key={d.label} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono text-xs text-muted-foreground">{d.value.toLocaleString("en-US")}</span>
                  <span
                    aria-hidden="true"
                    className={
                      d.label === "Deficit"
                        ? "w-full rounded-t-md border border-b-0 border-dashed border-primary/70 bg-linear-to-t from-primary/10 to-primary/35"
                        : "w-full rounded-t-md bg-linear-to-t from-primary/45 to-primary"
                    }
                    style={{ height: `${Math.max(6, (d.value / MAX) * 72)}px` }}
                  />
                  <span className="text-xs text-muted-foreground">{d.label}</span>
                </li>
              ))}
            </ul>
          </figure>
        </div>

        <p className="relative mx-auto mt-8 max-w-xl text-center text-xs text-muted-foreground">{AI.footnote}</p>
      </div>
    </section>
  );
}
