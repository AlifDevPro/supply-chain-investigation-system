import { SOURCES } from "./content";

export function SourcesStrip() {
  return (
    <section aria-labelledby="sources-title" className="pb-20 md:pb-32">
      <div className="mx-auto max-w-6xl px-5 text-center md:px-8">
        <h2 id="sources-title" className="text-sm text-foreground/80">
          {SOURCES.title}
        </h2>
        <ul className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
          {SOURCES.items.map(({ label, Icon }) => (
            <li key={label} className="flex items-center justify-center gap-2 text-muted-foreground">
              <Icon aria-hidden="true" className="size-6 stroke-[1.5]" />
              <span className="text-base font-semibold tracking-tight">{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
