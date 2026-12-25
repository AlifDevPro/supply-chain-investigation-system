"use client";

import { CalendarClock, ChevronDown, Package } from "lucide-react";
import { ClaimStateBadge } from "@/components/status/claim-state-badge";
import { ImpactStatusBadge } from "@/components/status/impact-status-badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { DeliveryRiskResult, ImpactCalculationResult } from "@/lib/domain";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { slackText } from "./case-header";
import { EvidenceRef } from "./evidence-ref";

type Input = ImpactCalculationResult["inputs"][number];

function InputsList({ inputs, onOpenEvidence }: { inputs: Input[]; onOpenEvidence: (id: string) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-dense">
        <caption className="sr-only">Numbers used and where they came from</caption>
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-1.5 pr-4 font-medium">Number used</th>
            <th scope="col" className="py-1.5 pr-4 font-medium">Value</th>
            <th scope="col" className="py-1.5 pr-4 font-medium">Status</th>
            <th scope="col" className="py-1.5 font-medium">Source</th>
          </tr>
        </thead>
        <tbody>
          {inputs.map((i, n) => (
            <tr key={`${i.id}-${n}`} className="align-top">
              <td className="py-2 pr-4">{i.label}</td>
              <td className="py-2 pr-4">
                {i.value === null ? (
                  <span className="text-muted-foreground">{i.note ?? "missing"}</span>
                ) : (
                  <>
                    <span className="font-mono tabular-nums">{formatQuantity(i.value, i.unit)}</span>
                    {i.note ? <div className="text-xs text-muted-foreground">{i.note}</div> : null}
                  </>
                )}
              </td>
              <td className="py-2 pr-4">
                <ClaimStateBadge state={i.state} />
              </td>
              <td className="max-w-48 py-2">
                {i.evidenceId ? <EvidenceRef id={i.evidenceId} onOpen={onOpenEvidence} /> : <span className="text-xs text-muted-foreground">not found</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Bullets({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="mb-1.5 text-sm font-semibold tracking-tight">{title}</h3>
      <ul className="list-disc space-y-1.5 pl-4 text-sm leading-6">
        {[...new Set(items)].map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function Figure({
  label,
  icon: Icon,
  value,
  testId,
  status,
  children,
}: {
  label: string;
  icon: typeof Package;
  value: string;
  testId: string;
  status: DeliveryRiskResult["status"];
  children: React.ReactNode;
}) {
  return (
    <div className="investigation-card min-w-0 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <Icon aria-hidden="true" className="size-3.5" />
        {label}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[1.35rem] leading-7 font-semibold tracking-tight tabular-nums" data-testid={testId}>
          {value}
        </span>
        <ImpactStatusBadge status={status} />
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{children}</p>
    </div>
  );
}

/**
 * The deterministic shortage and delivery-risk results in one place: the figures, which orders are affected, and,
 * folded away, the numbers used with their sources, the assumptions and what would change the result. Display
 * only; every number comes from src/lib/impact.
 */
export function ImpactPanel({
  impact,
  risk,
  onOpenEvidence,
}: {
  impact: ImpactCalculationResult | null;
  risk: DeliveryRiskResult | null;
  onOpenEvidence: (id: string) => void;
}) {
  const inputs = [...(impact?.inputs ?? []), ...(risk?.inputs ?? [])];
  const assumptions = [...(impact?.assumptions ?? []), ...(risk?.assumptions ?? [])];
  const missing = [...(impact?.missing ?? []), ...(risk?.missing ?? [])];
  const conflicts = [...(impact?.conflicts ?? []), ...(risk?.conflicts ?? [])];
  const provisional = impact?.status === "provisional" || risk?.status === "provisional";
  const calculatedAt = impact?.calculatedAt ?? risk?.calculatedAt ?? null;

  return (
    <div className="space-y-5">
      <div className="grid gap-6 md:grid-cols-2">
        {impact ? (
          <Figure
            label="Material shortage"
            icon={Package}
            value={impact.deficit === null ? "Not calculable" : formatQuantity(impact.deficit, impact.unit)}
            testId="impact-result"
            status={impact.status}
          >
            Needed {formatQuantity(impact.requiredQuantity, impact.unit)}, usable {formatQuantity(impact.usableQuantity, impact.unit)}.
          </Figure>
        ) : null}
        {risk ? (
          <Figure label="Delivery timing" icon={CalendarClock} value={slackText(risk.slackDays)} testId="delivery-risk-result" status={risk.status}>
            {risk.promisedDate ? `Promised ${risk.promisedDate}` : "Promise date unknown"}
            {risk.expectedArrival ? ` · expected ${risk.expectedArrival}` : ""}
          </Figure>
        ) : null}
      </div>

      {provisional ? (
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">
          <strong className="font-medium text-foreground">Provisional.</strong> It is not a confirmed shortage.
        </p>
      ) : null}

      {risk && risk.affectedOrders.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold tracking-tight">Orders at risk</h3>
          <ul className="investigation-list text-sm">
            {risk.affectedOrders.map((o) => (
              <li key={o.productionOrderId} className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{o.productionOrderId}</span>
                <span className="text-muted-foreground">
                  {formatQuantity(o.quantity, o.unit)} · {o.requiredBy}
                </span>
                {o.evidenceId ? <EvidenceRef id={o.evidenceId} onOpen={onOpenEvidence} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Bullets title="What would change this result" items={missing} />

      <Collapsible>
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 py-1 text-left text-sm font-medium hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          How we calculated this
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 pt-3">
          <p className="text-sm text-muted-foreground">
            Calculated by the app from your records, not by AI
            {calculatedAt ? (
              <>
                {" "}
                · <time dateTime={calculatedAt}>{formatDateTime(calculatedAt)}</time>
              </>
            ) : null}
            .
          </p>
          {inputs.length ? <InputsList inputs={inputs} onOpenEvidence={onOpenEvidence} /> : null}
          <Bullets title="Assumptions" items={assumptions} />
          <Bullets title="Numbers that disagree" items={conflicts} />
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
