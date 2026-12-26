import type { InvestigationDetail } from "@/lib/domain";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { readableCaseText } from "@/lib/investigation/display-text";
import { EvidenceRef } from "./evidence-ref";

function outcomeSummary(detail: InvestigationDetail): string {
  const { case: current, impact, deliveryRisk } = detail;
  if (impact) {
    if (impact.deficit === null) return "Order impact cannot be calculated from the available records yet.";
    if (impact.deficit > 0) {
      const qualifier = impact.status === "verified" ? "Verified material shortfall" : "Potential material shortfall";
      return `${qualifier}: ${formatQuantity(impact.deficit, impact.unit)}.`;
    }
    return impact.status === "verified"
      ? "No material shortfall calculated from the verified inputs."
      : "No material shortfall calculated from the available inputs; the result is still provisional.";
  }
  if (deliveryRisk && deliveryRisk.delayDays === null) {
    return "Delivery impact cannot be calculated from the available records yet.";
  }
  if (deliveryRisk?.delayDays !== null && deliveryRisk?.delayDays !== undefined) {
    if (deliveryRisk.delayDays > 0) {
      const orders = deliveryRisk.affectedOrders.length;
      return `Expected arrival is ${deliveryRisk.delayDays} days after the recorded promise${orders ? `; ${orders} production order${orders === 1 ? " is" : "s are"} affected` : ""}.`;
    }
    return "No delivery delay against the recorded promise was calculated.";
  }
  if (detail.conflicts.length || detail.unknowns.length || current.impactStatus === "incalculable") {
    const reason = detail.conflicts[0]?.description ?? detail.unknowns[0]?.description;
    return reason ? `Order impact is not confirmed yet. ${readableCaseText(reason)}` : "Order impact cannot be calculated from the available records yet.";
  }
  return "No order impact identified in the connected records checked.";
}

export function DecisionBrief({ detail, onOpen }: { detail: InvestigationDetail; onOpen: (id: string) => void }) {
  const { case: current, decision, impact } = detail;
  if (!decision || !["needs_review", "investigating", "awaiting_approval"].includes(current.state)) return null;
  const run = detail.runs?.[0];
  const source = decision.model ? `AI-selected findings · ${decision.model}`
    : decision.summarySource === "unavailable" ? "Rule summary · AI unavailable" : "Rule summary";
  const priority = detail.unknowns.find(g => g.id === decision.priorityGap);
  const blocker = detail.conflicts[0]?.description ?? priority?.description ?? impact?.missing[0] ?? detail.unknowns[0]?.description;
  return (
    <section aria-label="Investigation outcome and next action" className="space-y-4 rounded-xl border bg-card p-4 text-sm leading-6 [overflow-wrap:anywhere] sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">Outcome so far</h2>
        {detail.evidence.some(e => e.dataMode === "synthetic") && <span className="text-xs font-medium">Includes synthetic data</span>}
        <span className="text-xs text-muted-foreground">{current.ownerRole} · Advisory only · Not approved</span>
      </div>
      <p className="max-w-4xl text-base font-medium">{outcomeSummary(detail)}</p>
      <div className="rounded-lg bg-muted/60 px-3 py-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recommended next action</h3>
        <p className="mt-1 text-sm font-medium">{decision.action}</p>
        {blocker && <p className="mt-1 text-xs text-muted-foreground">Before acting: {readableCaseText(blocker)}</p>}
      </div>
      {decision.options.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <h3 className="font-medium">Possible supplier leads</h3>
          {decision.options.map(line => (
            <div key={line.meta.recordId} className="grid gap-1 rounded-lg bg-muted px-3 py-2 sm:grid-cols-2 lg:grid-cols-3">
              <div><strong>{line.supplierName}</strong><p>{line.purchaseOrderId} · Line {line.lineNo} · v{line.meta.recordVersion}</p></div>
              <div>{line.unit ? formatQuantity(line.quantity, line.unit) : `${new Intl.NumberFormat("en-US").format(line.quantity)} ${line.reportedUnit ?? "unrecognized unit"}`} ordered<p>{line.promisedDate ? `Promised ${line.promisedDate}` : "Promise date not provided"}</p></div>
              <p>Uncommitted quantity, supplier eligibility, quality, arrival and price not verified.</p>
            </div>
          ))}
          <p className="text-xs leading-5 text-muted-foreground">These are existing purchase-order leads, not confirmed spare supply. Their ordered quantities stay committed to their own orders and do not reduce this case’s deficit.</p>
        </div>
      )}
      {decision.search === "searched" && !decision.options.length && <p>No matching supplier lead was found in the open purchase orders checked.</p>}
      {decision.search === "limited" && <p>Only the first matching open purchase-order lines were checked for supplier leads.</p>}
      {["incomplete", "unavailable"].includes(decision.search) && <p>Alternative supply could not be assessed with the current records.</p>}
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
