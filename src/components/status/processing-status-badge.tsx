import { Ban, Check, CopyCheck, Hourglass, Pencil, ShieldAlert } from "lucide-react";
import type { DedupeStatus, ProcessingStatus } from "@/lib/domain";
import { StatusChip, type StatusTone } from "./chip";

/**
 * How a submitted signal was handled. Always text plus icon (never color alone). `held_for_review` means a
 * human decision is pending; it is not an error.
 */
const CONFIG: Record<ProcessingStatus, { label: string; Icon: typeof Ban; tone: StatusTone }> = {
  rejected: { label: "Rejected: invalid input", Icon: ShieldAlert, tone: "bad" },
  duplicate: { label: "Duplicate", Icon: CopyCheck, tone: "muted" },
  triaged: { label: "Triaged", Icon: Check, tone: "moss" },
  held_for_review: { label: "Held for review", Icon: Hourglass, tone: "wait" },
};

export function ProcessingStatusBadge({ status, className }: { status: ProcessingStatus; className?: string }) {
  const { label, Icon, tone } = CONFIG[status];
  return <StatusChip tone={tone} Icon={Icon} label={label} className={className} data-processing-status={status} />;
}

export function RevisionBadge({ dedupe, className }: { dedupe: DedupeStatus | null; className?: string }) {
  if (dedupe !== "revision") return null;
  return <StatusChip tone="bad" Icon={Pencil} label="Revision" className={className} />;
}
