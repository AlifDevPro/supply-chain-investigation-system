import Link from "next/link";
import { LogoMark } from "@/components/shell/logo";
import { FOOTER } from "./content";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-start md:justify-between md:px-8">
        <div className="max-w-sm">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <LogoMark className="size-6" />
            Supply Chain Investigation
          </div>
          <p className="mt-3 text-dense text-muted-foreground">{FOOTER.tagline}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-dense">
            {FOOTER.links.map((l) =>
              l.href.startsWith("#") ? (
                <li key={l.label}>
                  <a href={l.href} className="text-muted-foreground hover:text-foreground">
                    {l.label}
                  </a>
                </li>
              ) : (
                <li key={l.label}>
                  <Link href={l.href} className="text-muted-foreground hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ),
            )}
          </ul>
        </nav>
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-6xl px-5 py-4 text-xs text-muted-foreground md:px-8">{FOOTER.note}</p>
      </div>
    </footer>
  );
}
