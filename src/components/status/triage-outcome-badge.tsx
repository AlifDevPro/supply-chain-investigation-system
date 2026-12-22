import { CircleMinus, CircleQuestionMark, Link2, SearchCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import type { TriageOutcome } from "@/lib/domain";
import { StatusChip, type StatusTone } from "./chip";

export const TRIAGE_LABEL: Record<TriageOutcome, string> = {
  irrelevant: "Irrelevant",
  relevant: "Relevant",
  uncertain: "Uncertain, kept for review",
  related_existing: "Related to open case",
  high_impact: "High impact",
};

const STYLE: Record<TriageOutcome, { tone: StatusTone; Icon: LucideIcon }> = {
  irrelevant: { tone: "muted", Icon: CircleMinus },
  relevant: { tone: "neutral", Icon: SearchCheck },
  uncertain: { tone: "wait", Icon: CircleQuestionMark },
  related_existing: { tone: "moss", Icon: Link2 },
  high_impact: { tone: "bad", Icon: TriangleAlert },
};

export function TriageOutcomeBadge({ outcome, className }: { outcome: TriageOutcome; className?: string }) {
  const { tone, Icon } = STYLE[outcome];
  return <StatusChip tone={tone} Icon={Icon} label={TRIAGE_LABEL[outcome]} className={className} data-triage-outcome={outcome} />;
}
