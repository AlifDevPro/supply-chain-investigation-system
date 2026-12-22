import Link from "next/link";
import { Menu } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { NAV_LINKS, WORKSPACE_HREF } from "./content";

export function SiteHeader() {
  return (
    <header className="relative z-20">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5 md:h-20 md:px-8">
        <Link href="/" className="flex items-center gap-2 rounded-md text-sm font-semibold tracking-tight" aria-label="Supply Chain Investigation, home">
          <LogoMark className="size-7" />
          <span className="leading-tight whitespace-nowrap">
            Supply Chain
            <span className="block text-xs font-medium text-muted-foreground">Investigation</span>
          </span>
        </Link>

        <nav aria-label="Primary" className="mx-auto hidden md:block">
          <ul className="flex items-center gap-8 text-sm">
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="rounded-sm text-foreground/80 transition-colors hover:text-foreground">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <ThemeToggle />
          <Link href="/login" className="hidden rounded-sm px-2 text-sm text-foreground/80 hover:text-foreground sm:inline">
            Sign in
          </Link>
          <Button asChild size="sm" className="hidden h-9 rounded-lg bg-foreground px-4 text-background hover:bg-foreground/85 sm:inline-flex">
            <Link href={WORKSPACE_HREF}>Open workspace</Link>
          </Button>
          <details className="group relative md:hidden">
            <summary
              className="flex size-9 cursor-pointer list-none items-center justify-center rounded-md hover:bg-accent [&::-webkit-details-marker]:hidden"
              aria-label="Open menu"
            >
              <Menu aria-hidden="true" className="size-5" />
            </summary>
            <nav aria-label="Mobile" className="absolute right-0 mt-2 w-52 rounded-xl border bg-card p-2 shadow-overlay">
              <ul className="space-y-1 text-sm">
                {NAV_LINKS.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="block rounded-md px-3 py-2.5 hover:bg-accent">
                      {l.label}
                    </a>
                  </li>
                ))}
                <li>
                  <Link href="/login" className="block rounded-md px-3 py-2.5 hover:bg-accent">
                    Sign in
                  </Link>
                </li>
                <li className="sm:hidden">
                  <Link href={WORKSPACE_HREF} className="block rounded-md bg-foreground px-3 py-2.5 font-medium text-background">
                    Open workspace
                  </Link>
                </li>
              </ul>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
