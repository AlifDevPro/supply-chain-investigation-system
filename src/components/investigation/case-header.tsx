"use client";

import Link from "next/link";
import { ArrowLeft, CalendarClock, ClipboardList, Gauge, ScanSearch, SearchCheck } from "lucide-react";
import { CaseStateBadge } from "@/components/status/case-state-badge";
import { ImpactStatusBadge } from "@/components/status/impact-status-badge";
import { SeverityIndicator } from "@/components/status/severity-indicator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DeliveryRiskResult, InvestigationCase } from "@/lib/domain";
import { formatDateTime, formatQuantity } from "@/lib/format";
import { readableCaseText, readableReviewReason } from "@/lib/investigation/display-text";
import { InvestigationLiveMark } from "./investigation-live-mark";

export function slackText(days: number | null): string {
  if (days === null) return "Not calculable";
  if (days === 0) return "No slack";
  return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ${days > 0 ? "of slack" : "short"}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="investigation-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function reviewReasons(reason: string | null): string[] {
  return (reason ?? "A person must review this case.")
    .split(";")
    .map((part) => readableReviewReason(part.trim()))
    .filter(Boolean);
}

/**
 * Left identity column of the product-details investigation view: case mark, owner, primary action,
 * and Details / Status fields. Figures come from the deterministic calculations.
 */
export function CaseHeader({
  c,
  deliveryRisk = null,
  detailAvailable = true,
  actions,
  onOpenTab,
}: {
  c: InvestigationCase;
  deliveryRisk?: DeliveryRiskResult | null;
  detailAvailable?: boolean;
  actions?: React.ReactNode;
  onOpenTab?: (tab: "findings" | "impact" | "actions") => void;
}) {
  const deficit = c.shortage?.quantity ?? null;
  const reasons = reviewReasons(c.reviewReason);
  const summary = readableCaseText(c.summary);
  const showSummary = summary !== c.title;
  return (
    <header className="investigation-identity">
      <Link href="/investigations" className="investigation-back">
        <ArrowLeft aria-hidden="true" className="size-3.5" />
        Back to investigations
      </Link>

      <div className="investigation-mark" aria-hidden="true">
        <SearchCheck className="size-8" />
      </div>
      <h1 className="investigation-identity-title">{c.title}</h1>
      <p className="investigation-identity-sub">{c.ownerName}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <InvestigationLiveMark />
        <SeverityIndicator severity={c.severity} />
        <CaseStateBadge state={c.state} />
      </div>

      <div className="investigation-icon-row">
        <button type="button" className="investigation-icon-btn" aria-label="Findings" onClick={() => onOpenTab?.("findings")}>
          <ScanSearch aria-hidden="true" className="size-4" />
        </button>
        <button type="button" className="investigation-icon-btn" aria-label="Impact" onClick={() => onOpenTab?.("impact")}>
          <Gauge aria-hidden="true" className="size-4" />
        </button>
        <button type="button" className="investigation-icon-btn" aria-label="Recommended actions" onClick={() => onOpenTab?.("actions")}>
          <ClipboardList aria-hidden="true" className="size-4" />
        </button>
      </div>

      <button type="button" className="investigation-cta" onClick={() => onOpenTab?.("actions")}>
        {c.requiresReview ? "Review this case" : "Open next step"}
      </button>
      {actions ? <div className="mt-3 w-full">{actions}</div> : null}

      {showSummary ? <p className="sr-only">{summary}</p> : null}

      <Tabs defaultValue="details" className="mt-5 w-full">
        <TabsList variant="line" className="grid w-full grid-cols-2">
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="status">Status</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="pt-3">
          <dl className="investigation-fields">
            <Field label="Case">{c.id}</Field>
            <Field label="Updated">
              <time dateTime={c.updatedAt}>{formatDateTime(c.updatedAt)}</time>
            </Field>
            <Field label="Owner">{c.ownerName}</Field>
            <Field label="Role">{c.ownerRole}</Field>
            <Field label="Impact">
              <div className="font-semibold tabular-nums">
                {c.shortage ? (deficit === null ? "Not calculable" : formatQuantity(deficit, c.shortage.unit)) : readableCaseText(c.impactLabel)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {c.shortage ? <span className="text-xs text-muted-foreground">shortage</span> : null}
                <ImpactStatusBadge status={c.impactStatus} />
              </div>
              {c.impactStatus === "provisional" ? (
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {detailAvailable ? "Not a confirmed figure." : "Not a confirmed figure. Its inputs are not included in this demo."}
                </p>
              ) : null}
            </Field>
            <Field label="Delivery">
              {deliveryRisk ? (
                <>
                  <div className="inline-flex items-center gap-1.5 font-medium">
                    <CalendarClock aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    {slackText(deliveryRisk.slackDays)}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {deliveryRisk.expectedArrival ? `Expected ${deliveryRisk.expectedArrival}` : "Arrival date unknown"}
                    {deliveryRisk.earliestRequiredBy ? ` · needed by ${deliveryRisk.earliestRequiredBy}` : ""}
                  </p>
                </>
              ) : (
                <p className="text-sm leading-6 text-muted-foreground">Arrival timing is not calculated for this case.</p>
              )}
            </Field>
            <Field label="Next step">{c.nextAction}</Field>
          </dl>
        </TabsContent>
        <TabsContent value="status" className="pt-3">
          <dl className="investigation-fields">
            <Field label="State">
              <CaseStateBadge state={c.state} />
            </Field>
            <Field label="Severity">
              <SeverityIndicator severity={c.severity} />
            </Field>
            <Field label="Review">{c.requiresReview ? "Needs a person" : "No review requested"}</Field>
          </dl>
          {c.requiresReview ? (
            <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </TabsContent>
      </Tabs>
    </header>
  );
}
