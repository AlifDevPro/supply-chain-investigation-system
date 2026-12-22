import { CircleCheck, CircleDotDashed, CircleQuestionMark, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusChip, type StatusTone } from "./chip";

export type ImpactStatus = "verified" | "provisional" | "incalculable" | "none";

const CONFIG: Record<Exclude<ImpactStatus, "none">, { label: string; Icon: LucideIcon; tone: StatusTone; title: string }> = {
  verified: {
    label: "Verified",
    Icon: CircleCheck,
    tone: "good",
    title: "Every input is verified. The calculation is confirmed.",
  },
  provisional: {
    label: "Provisional",
    Icon: CircleDotDashed,
    tone: "wait",
    title: "Calculated from unverified inputs or with explicit assumptions. Not a confirmed figure.",
  },
  incalculable: {
    label: "Not calculable",
    Icon: CircleQuestionMark,
    tone: "muted",
    title: "Required inputs are missing, so no figure is shown.",
  },
};

/** Verification status of an impact calculation. Provisional is never styled like verified. */
export function ImpactStatusBadge({ status, className }: { status: ImpactStatus; className?: string }) {
  if (status === "none") return <span className={cn("text-xs text-text-tertiary", className)}>No impact quantified</span>;
  const { label, Icon, tone, title } = CONFIG[status];
  return <StatusChip tone={tone} Icon={Icon} label={label} className={className} title={title} data-impact-status={status} />;
}
