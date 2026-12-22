import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Plain tag (tool names, origins, event types). Status components use StatusChip instead. */
export function Chip({ className, children, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-transparent bg-muted px-2 text-xs font-medium whitespace-nowrap text-muted-foreground [&_svg]:size-3 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

/**
 * Semantic tone of a status. The circle stays in the moss family; only the glyph takes a restrained
 * semantic color, so a page full of statuses reads calm. `good` is the one filled circle.
 */
export type StatusTone = "good" | "moss" | "neutral" | "muted" | "wait" | "bad";

export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  good: "bg-linear-to-br from-primary to-primary/70 text-primary-foreground",
  moss: "bg-linear-to-br from-primary-subtle to-card text-primary ring-1 ring-primary/25",
  neutral: "bg-linear-to-br from-muted to-card text-foreground/75 ring-1 ring-border-strong/60",
  muted: "bg-linear-to-br from-muted to-card text-text-tertiary ring-1 ring-border",
  wait: "bg-linear-to-br from-primary-subtle/70 to-card text-status-stale ring-1 ring-status-stale/30",
  bad: "bg-linear-to-br from-primary-subtle/70 to-card text-status-conflicted ring-1 ring-status-conflicted/30",
};

/** Icon circle for a tone, reused by StatusChip, counts and stage tracks. */
export function StatusDot({
  tone,
  Icon,
  size = "sm",
  className,
}: {
  tone: StatusTone;
  Icon: LucideIcon;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-tone={tone}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full",
        size === "sm" && "size-[18px] [&_svg]:size-3",
        size === "md" && "size-6 [&_svg]:size-3.5",
        size === "lg" && "size-9 [&_svg]:size-4",
        STATUS_TONE_CLASS[tone],
        className,
      )}
    >
      <Icon strokeWidth={2.25} />
    </span>
  );
}

/** Status = icon circle + quiet text label. The label is always rendered, so color is never the only cue. */
export function StatusChip({
  tone,
  Icon,
  label,
  className,
  ...props
}: { tone: StatusTone; Icon: LucideIcon; label: React.ReactNode } & Omit<React.ComponentProps<"span">, "children">) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground", className)}
      {...props}
    >
      <StatusDot tone={tone} Icon={Icon} />
      <span>{label}</span>
    </span>
  );
}
