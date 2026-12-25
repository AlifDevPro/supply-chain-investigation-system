import { Building2, ChevronDown, ClipboardList, Factory, Layers, Package, Truck, type LucideIcon } from "lucide-react";
import type { EntityEdge, EntityKind, EntityNode } from "@/lib/domain";
import { humanize } from "@/lib/format";
import { EvidenceRef } from "./evidence-ref";

const KIND_ICON: Record<EntityKind, LucideIcon> = {
  supplier: Building2,
  purchase_order: Package,
  material: Layers,
  production_order: ClipboardList,
  factory: Factory,
  shipment: Truck,
};

/**
 * Supplier -> purchase order -> material -> production order -> factory -> shipment, as a visual chain.
 * Each link is labelled verified or inferred in words. The relationship is never shown by colour alone.
 * Each node links to the evidence behind it.
 */
export function EntityChain({
  nodes,
  edges,
  onOpenEvidence,
}: {
  nodes: EntityNode[];
  edges: EntityEdge[];
  onOpenEvidence: (id: string) => void;
}) {
  return (
    <ol aria-label="Entity chain" className="investigation-flow">
      {nodes.map((n, i) => {
        const next = nodes[i + 1];
        const edge = next ? edges.find((e) => e.from === n.id && e.to === next.id) : undefined;
        const Icon = KIND_ICON[n.kind];
        return (
          <li key={n.id}>
            <div className="investigation-card flex items-start gap-3">
              <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-foreground" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{humanize(n.kind)}</div>
                <div className="text-sm leading-5 font-semibold text-foreground">{n.label}</div>
                <div className="text-xs leading-5 text-muted-foreground">{n.detail}</div>
              </div>
              {n.evidenceId ? <EvidenceRef id={n.evidenceId} onOpen={onOpenEvidence} /> : null}
            </div>
            {next ? (
              <div className="flex items-center gap-2 py-1.5 pl-1.5 text-xs text-muted-foreground">
                <ChevronDown aria-hidden="true" className="size-3.5" />
                <span className="font-medium text-foreground">
                  {edge ? (edge.relationship === "verified" ? "Verified link" : "Inferred link") : "Relationship not recorded"}
                </span>
                {edge ? <span className="sr-only">{edge.basis}</span> : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
