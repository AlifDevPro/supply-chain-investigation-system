import {
  Clock,
  CircleCheck,
  CircleDotDashed,
  CircleQuestionMark,
  GitBranch,
  Quote,
  Split,
  type LucideIcon,
} from "lucide-react";
import type { ClaimState } from "@/lib/domain";
import { StatusChip, type StatusTone } from "./chip";

/**
 * Claim / verification state. Never relies on color alone: every state has a distinct icon and a text label.
 */
export const CLAIM_STATE_CONFIG: Record<ClaimState, { label: string; Icon: LucideIcon; tone: StatusTone; description: string }> = {
  verified: {
    label: "Verified",
    Icon: CircleCheck,
    tone: "good",
    description: "Supported by authoritative evidence or a completed verification.",
  },
  reported: {
    label: "Reported",
    Icon: Quote,
    tone: "neutral",
    description: "Stated by a source but not independently confirmed.",
  },
  inferred: {
    label: "Inferred",
    Icon: GitBranch,
    tone: "moss",
    description: "Derived from evidence through a documented inference.",
  },
  assumed: {
    label: "Assumed",
    Icon: CircleDotDashed,
    tone: "muted",
    description: "Temporarily accepted for analysis; not verified.",
  },
  unknown: {
    label: "Unknown",
    Icon: CircleQuestionMark,
    tone: "muted",
    description: "Required information is unavailable.",
  },
  conflicted: {
    label: "Conflicted",
    Icon: Split,
    tone: "bad",
    description: "Relevant sources disagree.",
  },
  stale: {
    label: "Stale",
    Icon: Clock,
    tone: "wait",
    description: "May no longer reflect current conditions.",
  },
};

export const CLAIM_STATE_LABEL: Record<ClaimState, string> = Object.fromEntries(
  Object.entries(CLAIM_STATE_CONFIG).map(([k, v]) => [k, v.label]),
) as Record<ClaimState, string>;

export const CLAIM_STATE_DESCRIPTION: Record<ClaimState, string> = Object.fromEntries(
  Object.entries(CLAIM_STATE_CONFIG).map(([k, v]) => [k, v.description]),
) as Record<ClaimState, string>;

export function ClaimStateBadge({ state, className }: { state: ClaimState; className?: string }) {
  const { label, Icon, tone, description } = CLAIM_STATE_CONFIG[state];
  return <StatusChip tone={tone} Icon={Icon} label={label} className={className} title={description} data-claim-state={state} />;
}
