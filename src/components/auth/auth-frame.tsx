import Link from "next/link";
import type { ReactNode } from "react";
import { HeroBackdrop } from "@/components/marketing/hero";
import { LogoMark } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export function AuthFrame({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col overflow-hidden bg-background">
      <HeroBackdrop />
      <header className="relative z-10 mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5 md:h-20 md:px-8">
        <Link href="/" className="flex items-center gap-2 rounded-md text-sm font-semibold tracking-tight" aria-label="Supply Chain Investigation, home">
          <LogoMark className="size-7" />
          <span className="leading-tight whitespace-nowrap">
            Supply Chain
            <span className="block text-xs font-medium text-muted-foreground">Investigation</span>
          </span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="relative z-10 mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center px-5 pt-6 pb-16">
        <div className="text-center">
          <h1 className="font-serif text-[2rem] leading-tight font-semibold tracking-tight text-balance">{title}</h1>
          <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="mt-8 rounded-2xl bg-card p-6 shadow-float-lg">{children}</div>
      </main>
    </div>
  );
}
