import { AiSection } from "./ai-section";
import { BentoGrid } from "./bento-grid";
import { GettingStarted } from "./getting-started";
import { Hero, HeroBackdrop } from "./hero";
import { HowItWorks } from "./how-it-works";
import { SecurityCard } from "./security-card";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { SourcesStrip } from "./sources-strip";

export function HomePage() {
  return (
    <div className="relative">
      <HeroBackdrop />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-3 focus:py-2 focus:text-background"
      >
        Skip to main content
      </a>
      <SiteHeader />
      <main id="main" className="overflow-x-clip">
        <Hero />
        <SourcesStrip />
        <HowItWorks />
        <AiSection />
        <BentoGrid />
        <SecurityCard />
        <GettingStarted />
      </main>
      <SiteFooter />
    </div>
  );
}
