import {
  ClipboardList,
  FileText,
  Layers,
  Lock,
  Mail,
  NotebookPen,
  ShieldCheck,
  Truck,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import { CLAIM_STATE_CONFIG } from "@/components/status/claim-state-badge";
import { StatusDot } from "@/components/status/chip";
import type { EvidenceItem } from "@/lib/domain";
import { formatDateTime } from "@/lib/format";
import { SOURCE_TYPE_LABEL } from "./source-excerpt-drawer";

const SOURCE_ICON: Record<EvidenceItem["sourceType"], LucideIcon> = {
  supplier_email: Mail,
  erp_purchase_order: FileText,
  inventory_balance: Warehouse,
  inventory_reservation: Lock,
  production_order: ClipboardList,
  shipment: Truck,
  quality_record: ShieldCheck,
  manual_report: NotebookPen,
  material_master: Layers,
};

/** Compact evidence rows. Each opens the source excerpt drawer; no full source record is shown or copied. */
export function EvidenceList({ evidence, onOpen }: { evidence: EvidenceItem[]; onOpen: (id: string) => void }) {
  return (
    <ul className="investigation-list">
      {evidence.map((e) => {
        const Icon = SOURCE_ICON[e.sourceType];
        const status = CLAIM_STATE_CONFIG[e.verificationStatus];
        return (
          <li key={e.id}>
            <button
              type="button"
              onClick={() => onOpen(e.id)}
              aria-label={`Open source: ${e.title}`}
              className="investigation-card flex w-full items-start gap-2.5 text-left transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm leading-5 font-medium text-foreground">{e.title}</span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                  {SOURCE_TYPE_LABEL[e.sourceType]} · <time dateTime={e.observedAt}>{formatDateTime(e.observedAt)}</time>
                </span>
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                <StatusDot tone={status.tone} Icon={status.Icon} />
                {status.label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
