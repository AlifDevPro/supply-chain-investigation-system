import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleX,
  Eye,
  Hourglass,
  Inbox,
  Loader,
  Play,
  SearchCheck,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import type { CaseState } from "@/lib/domain";
import { StatusChip, type StatusTone } from "./chip";

const NEUTRAL: StatusTone = "neutral";
const REVIEW: StatusTone = "moss";
const GOOD: StatusTone = "good";
const BAD: StatusTone = "bad";
const WAIT: StatusTone = "wait";

export const CASE_STATE_CONFIG: Record<CaseState, { label: string; Icon: LucideIcon; tone: StatusTone }> = {
  received: { label: "Received", Icon: Inbox, tone: NEUTRAL },
  triaging: { label: "Triaging", Icon: Loader, tone: NEUTRAL },
  investigating: { label: "Investigating", Icon: SearchCheck, tone: NEUTRAL },
  needs_review: { label: "Needs review", Icon: Eye, tone: REVIEW },
  awaiting_approval: { label: "Awaiting approval", Icon: Hourglass, tone: REVIEW },
  approved: { label: "Approved", Icon: ShieldCheck, tone: GOOD },
  executing: { label: "Executing", Icon: Play, tone: NEUTRAL },
  awaiting_verification: { label: "Awaiting verification", Icon: CircleDashed, tone: WAIT },
  resolved: { label: "Resolved", Icon: CircleCheck, tone: GOOD },
  rejected: { label: "Rejected", Icon: X, tone: BAD },
  dismissed: { label: "Dismissed", Icon: X, tone: NEUTRAL },
  failed: { label: "Failed", Icon: CircleX, tone: BAD },
  cancelled: { label: "Cancelled", Icon: X, tone: NEUTRAL },
  blocked: { label: "Blocked", Icon: Ban, tone: BAD },
};

export function CaseStateBadge({ state, className }: { state: CaseState; className?: string }) {
  const { label, Icon, tone } = CASE_STATE_CONFIG[state];
  return <StatusChip tone={tone} Icon={Icon} label={label} className={className} data-case-state={state} />;
}
