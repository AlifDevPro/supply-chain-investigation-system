import { Clock, Inbox, Lock, TriangleAlert, type LucideIcon } from "lucide-react";
import { StatusDot } from "@/components/status/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Line-art rings around the state icon, echoing the connector rings used across the product. */
function StateArt({ Icon, danger }: { Icon: LucideIcon; danger: boolean }) {
  const ring = danger ? "border-status-conflicted/20" : "border-primary/20";
  return (
    <span aria-hidden="true" className="relative flex size-16 shrink-0 items-center justify-center">
      <span className={cn("absolute inset-0 rounded-full border", ring)} />
      <span className={cn("absolute inset-2.5 rounded-full border", ring)} />
      <span className="absolute top-1 right-2 size-1 rounded-full bg-primary/40" />
      <span className="absolute bottom-2 left-1 size-1 rounded-full bg-primary/30" />
      <StatusDot tone={danger ? "bad" : "moss"} Icon={Icon} size="lg" className="relative shadow-float" />
    </span>
  );
}

function StateFrame({
  Icon,
  title,
  children,
  actions,
  tone = "neutral",
  role,
  className,
}: {
  Icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: "neutral" | "danger";
  role?: "alert" | "status";
  className?: string;
}) {
  return (
    <div
      role={role}
      className={cn(
        "relative flex flex-col items-start gap-4 overflow-hidden rounded-2xl bg-linear-to-br from-card to-background px-5 py-5 shadow-float sm:flex-row sm:items-center",
        className,
      )}
    >
      <StateArt Icon={Icon} danger={tone === "danger"} />
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {children ? <div className="text-dense text-muted-foreground">{children}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  actions,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame Icon={Inbox} title={title} actions={actions} className={className}>
      {children}
    </StateFrame>
  );
}

export function ErrorState({
  title = "This data could not be loaded",
  children,
  actions,
  className,
}: {
  title?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame Icon={TriangleAlert} title={title} tone="danger" role="alert" actions={actions} className={className}>
      {children ?? "The source did not return a response. Nothing is shown rather than showing stale or partial values as current."}
    </StateFrame>
  );
}

export function PermissionDeniedState({
  title = "You do not have access to this data",
  children,
  actions,
  className,
}: {
  title?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame Icon={Lock} title={title} role="alert" actions={actions} className={className}>
      {children ?? "Your role or tenant scope does not include this record. Access is enforced by the backend, not by hiding this page."}
    </StateFrame>
  );
}

export function StaleDataBanner({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <div
      role="status"
      className={cn("flex items-center gap-3 rounded-2xl bg-card px-3 py-2.5 text-dense text-foreground shadow-float", className)}
    >
      <StatusDot tone="wait" Icon={Clock} size="md" />
      <p>
        <strong className="font-semibold text-status-stale">Stale data.</strong>{" "}
        <span className="text-muted-foreground">
          {children ?? "This view may not reflect current conditions. Treat values as of their capture time."}
        </span>
      </p>
    </div>
  );
}

/** Skeleton for tables and lists. Announced as busy; no shimmer animation. */
export function LoadingState({ label = "Loading", rows = 6, className }: { label?: string; rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={cn("space-y-2", className)}>
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-8 w-48 animate-none" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full animate-none" />
      ))}
    </div>
  );
}
