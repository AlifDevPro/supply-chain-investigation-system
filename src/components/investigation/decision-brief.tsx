import type { InvestigationDetail } from "@/lib/domain";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { readableCaseText } from "@/lib/investigation/display-text";
import { EvidenceRef } from "./evidence-ref";

export function DecisionBrief({ detail, onOpen }: { detail: InvestigationDetail; onOpen: (id: string) => void }) {
  const { case: current, decision, impact } = detail;
  if (!decision || !["needs_review", "investigating", "awaiting_approval"].includes(current.state)) return null;
  const run = detail.runs?.[0];
  const source = decision.model ? `AI-selected findings · ${decision.model}`
    : decision.summarySource === "unavailable" ? "Rule summary · AI unavailable" : "Rule summary";
  const priority = detail.unknowns.find(g => g.id === decision.priorityGap);
  const blocker = detail.conflicts[0]?.description ?? priority?.description ?? impact?.missing[0] ?? detail.unknowns[0]?.description;
  return (
    <section aria-label="Recommended next step" className="space-y-3 rounded-xl border bg-card p-4 text-sm leading-6 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">Recommended next step</h2>
        {detail.evidence.some(e => e.dataMode === "synthetic") && <span className="text-xs font-medium">Includes synthetic data</span>}
        <span className="text-xs text-muted-foreground">{current.ownerRole} · Advisory only · Not approved</span>
      </div>
      <p className="max-w-4xl text-base font-medium">{decision.action}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="font-medium">{readableCaseText(current.impactLabel)}</span>
        {blocker && <span className="text-muted-foreground">Check first · {blocker}</span>}
      </div>
      {decision.options.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <h3 className="font-medium">{impact ? "Possible coverage from other suppliers" : "Supplier leads from open orders"}</h3>
          {decision.options.map(line => (
            <div key={line.meta.recordId} className="grid gap-1 rounded-lg bg-muted px-3 py-2 sm:grid-cols-2 lg:grid-cols-3">
              <div><strong>{line.supplierName}</strong><p>{line.purchaseOrderId} · Line {line.lineNo} · v{line.meta.recordVersion}</p></div>
              <div>{formatQuantity(line.quantity, line.unit)} ordered<p>Promised {line.promisedDate}</p></div>
              {impact && line.coverage !== null ? <div className="tabular-nums">Could cover {formatQuantity(line.coverage, impact.unit)}<p>{formatQuantity(line.remaining, impact.unit)} remaining</p></div> : <p>Coverage unknown · Production demand missing</p>}
            </div>
          ))}
          <p className="text-xs leading-5 text-muted-foreground">Each line is a separate scenario. Confirm allocation, quality release, arrival and cost before requesting approval.</p>
        </div>
      )}
      {decision.search === "searched" && !decision.options.length && <p>No matching alternative in the open orders checked.</p>}
      {decision.search === "limited" && <p>Only the first matching order lines were evaluated.</p>}
      {["incomplete", "unavailable"].includes(decision.search) && <p>Alternative supply could not be assessed.</p>}
      <details className="border-t pt-2">
        <summary className="cursor-pointer rounded text-xs text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {source}{run && ` · ${formatDateTime(run.finishedAt)}`} · View evidence
        </summary>
        <p className="mt-2">{readableCaseText(current.summary)}</p>
        {decision.highlights.map(id => {
          const claim = detail.claims.find(c => c.id === id);
          return claim && <div key={id} className="mt-2"><span className="font-medium capitalize">{claim.state}</span> · {claim.statement}
            {claim.evidenceIds.map(ref => <EvidenceRef key={ref} id={ref} onOpen={onOpen} />)}
          </div>;
        })}
      </details>
    </section>
  );
}
