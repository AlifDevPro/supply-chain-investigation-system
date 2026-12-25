"use client";

import { ChevronDown } from "lucide-react";
import { ClaimStateBadge } from "@/components/status/claim-state-badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { EvidenceItem } from "@/lib/domain";
import { formatDateTime } from "@/lib/format";

export const SOURCE_TYPE_LABEL: Record<EvidenceItem["sourceType"], string> = {
  supplier_email: "Supplier email",
  erp_purchase_order: "Purchase order",
  inventory_balance: "Inventory balance",
  inventory_reservation: "Stock reservation",
  production_order: "Production order",
  shipment: "Shipment",
  quality_record: "Quality record",
  manual_report: "Team report",
  material_master: "Material master",
};

const METHOD_LABEL: Record<EvidenceItem["extractionMethod"], string> = {
  system_record: "Read from a system record",
  deterministic_rule: "Picked out by a fixed rule",
  ai_extraction: "Picked out by AI (not trusted until verified)",
  manual_entry: "Entered by a person",
};

/**
 * One source behind a finding: what it says (a short excerpt only), whether it is confirmed, where and when it
 * came from. `detailed` adds the record-level provenance (table, field, version) in a folded section.
 */
export function SourceExcerptDrawer({ evidence, onClose, detailed = false }: { evidence: EvidenceItem | null; onClose: () => void; detailed?: boolean }) {
  return (
    <Sheet open={evidence !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full max-w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle className="text-xl">{evidence?.title ?? "Source"}</SheetTitle>
          <SheetDescription>What this source reported. It is not proof on its own that it happened.</SheetDescription>
        </SheetHeader>
        {evidence ? (
          <div className="space-y-4 p-4">
            <ClaimStateBadge state={evidence.verificationStatus} />
            <figure className="space-y-1.5">
              <figcaption className="text-xs font-medium text-muted-foreground">Excerpt</figcaption>
              <blockquote className="text-sm leading-6 whitespace-pre-line text-foreground">{evidence.excerpt}</blockquote>
            </figure>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-dense">
              <dt className="text-muted-foreground">From</dt>
              <dd>
                {SOURCE_TYPE_LABEL[evidence.sourceType]} · {evidence.sourceSystem}
              </dd>
              <dt className="text-muted-foreground">Reference</dt>
              <dd className="break-all">{evidence.sourceRecordId}</dd>
              <dt className="text-muted-foreground">Seen</dt>
              <dd>{formatDateTime(evidence.observedAt)}</dd>
              {evidence.sourceReportedAt ? (
                <>
                  <dt className="text-muted-foreground">Dated</dt>
                  <dd>{formatDateTime(evidence.sourceReportedAt)}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">How</dt>
              <dd>{METHOD_LABEL[evidence.extractionMethod]}</dd>
            </dl>
            {detailed ? (
              <Collapsible>
                <CollapsibleTrigger className="group flex w-full items-center justify-between py-1 text-left text-sm font-medium hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  Record details
                  <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-dense">
                    {evidence.sourceTable ? (
                      <>
                        <dt className="text-muted-foreground">Table</dt>
                        <dd className="font-mono text-xs">{evidence.sourceTable}</dd>
                      </>
                    ) : null}
                    <dt className="text-muted-foreground">Field</dt>
                    <dd>{evidence.fieldLocation}</dd>
                    <dt className="text-muted-foreground">Record version</dt>
                    <dd className="font-mono text-xs">{evidence.recordVersion}</dd>
                    <dt className="text-muted-foreground">Evidence id</dt>
                    <dd className="font-mono text-xs">{evidence.id}</dd>
                  </dl>
                </CollapsibleContent>
              </Collapsible>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
