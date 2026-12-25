import { AskAiLauncher } from "@/components/assistant/ask-ai-launcher";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { LiveUpdatesProvider } from "./live-updates";
import { NotificationsProvider } from "./notifications";
import type { NotificationSummary } from "@/lib/information/view";

export type ShellIdentity = {
  displayName: string;
  email: string;
  roleLabel: string;
  organizationName: string;
};

/**
 * Application frame: skip link, sidebar, sticky header and the main landmark.
 * Pages render inside <main id="main-content">.
 */
export function AppShell({
  children,
  identity,
  notifications,
}: {
  children: React.ReactNode;
  identity: ShellIdentity;
  /** Open questions when the page loaded; null when they could not be read. Kept current on the client. */
  notifications: NotificationSummary | null;
}) {
  return (
    <LiveUpdatesProvider>
    <NotificationsProvider initial={notifications}>
      <SidebarProvider
        style={
          {
            "--sidebar-width": "14rem",
            "--sidebar-width-icon": "3.5rem",
          } as React.CSSProperties
        }
      >
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to main content
        </a>
        <AppSidebar identity={identity} />
        <SidebarInset className="min-w-0 bg-background">
          <AppHeader />
          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 outline-none sm:px-8 sm:py-6"
          >
            {children}
          </main>
        </SidebarInset>
        <AskAiLauncher />
      </SidebarProvider>
    </NotificationsProvider>
    </LiveUpdatesProvider>
  );
}
