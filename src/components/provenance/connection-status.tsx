import { Database, History, Radio, RefreshCw, Unplug, Clock, type LucideIcon } from "lucide-react";
import { StatusDot, type StatusTone } from "@/components/status/chip";
import { cn } from "@/lib/utils";

export type ConnectionState = "replay" | "snapshot" | "connected" | "reconnecting" | "stale" | "disconnected";

const CONFIG: Record<ConnectionState, { label: string; Icon: LucideIcon; tone: StatusTone }> = {
  replay: { label: "Recorded replay", Icon: History, tone: "neutral" },
  snapshot: { label: "Persisted snapshot", Icon: Database, tone: "neutral" },
  connected: { label: "Connected", Icon: Radio, tone: "good" },
  reconnecting: { label: "Reconnecting", Icon: RefreshCw, tone: "wait" },
  stale: { label: "Stale", Icon: Clock, tone: "wait" },
  disconnected: { label: "Disconnected", Icon: Unplug, tone: "bad" },
};

/**
 * Stream connection state, separate from event status. There is no live stream yet: fixtures render
 * `replay`, persisted data renders `snapshot` (read once at page load). The other states exist for the SSE
 * phase and are covered by tests.
 */
export function ConnectionStatus({
  state,
  detail,
  className,
}: {
  state: ConnectionState;
  detail?: string;
  className?: string;
}) {
  const { label, Icon, tone } = CONFIG[state];
  return (
    <span
      role="status"
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full bg-card py-1 pr-3 pl-1 text-xs font-medium whitespace-nowrap text-foreground shadow-float",
        className,
      )}
      data-connection-state={state}
    >
      <StatusDot tone={tone} Icon={Icon} />
      {label}
      {detail ? <span className="font-normal opacity-90">· {detail}</span> : null}
    </span>
  );
}
