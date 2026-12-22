import { CLAIM_STATE_CONFIG } from "@/components/status/claim-state-badge";
import type { ClaimState } from "@/lib/domain";
import { cn } from "@/lib/utils";

const SIZE = {
  sm: "size-6 [&_svg]:size-3.5",
  md: "size-7 [&_svg]:size-4",
} as const;

/**
 * Marketing-only claim state marker: a moss-gradient avatar whose icon carries the state.
 * The state name stays available to assistive tech and as a hover title, so meaning never depends on color.
 */
export function ClaimIcon({ state, size = "md", className }: { state: ClaimState; size?: keyof typeof SIZE; className?: string }) {
  const { label, Icon, description } = CLAIM_STATE_CONFIG[state];
  const strong = state === "verified";
  return (
    <span
      title={`${label}: ${description}`}
      data-claim-state={state}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full ring-1",
        strong
          ? "bg-linear-to-br from-primary to-primary/70 text-primary-foreground ring-primary/30"
          : "bg-linear-to-br from-primary-subtle to-card text-primary ring-primary/20",
        SIZE[size],
        className,
      )}
    >
      <Icon aria-hidden="true" strokeWidth={2.25} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
