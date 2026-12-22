import { CircleCheck, CircleMinus, CircleX, Hourglass, RotateCw, type LucideIcon } from "lucide-react";
import type { EventStatus as Status } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { StatusDot, type StatusTone } from "./chip";

export const EVENT_STATUS_CONFIG: Record<Status, { label: string; Icon: LucideIcon; text: string; tone: StatusTone }> = {
  completed: { label: "Completed", Icon: CircleCheck, text: "text-status-verified", tone: "good" },
  failed: { label: "Failed", Icon: CircleX, text: "text-status-conflicted", tone: "bad" },
  retrying: { label: "Retrying", Icon: RotateCw, text: "text-status-stale", tone: "wait" },
  waiting: { label: "Awaiting review", Icon: Hourglass, text: "text-primary", tone: "moss" },
  skipped: { label: "Skipped", Icon: CircleMinus, text: "text-text-tertiary", tone: "muted" },
};

/** Icon plus text. The status word is always rendered. */
export function EventStatus({ status, className }: { status: Status; className?: string }) {
  const { label, Icon, tone } = EVENT_STATUS_CONFIG[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-dense text-muted-foreground", className)} data-event-status={status}>
      <StatusDot tone={tone} Icon={Icon} />
      <span>{label}</span>
    </span>
  );
}
