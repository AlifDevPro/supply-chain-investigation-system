"use client";

import { useMemo, useState } from "react";
import { ClipboardList, Clock3, FileText, Gauge, History, Mail, ScanSearch, Workflow } from "lucide-react";
import { KIND_LABEL, signalSource } from "@/components/activity/feed";
import { InformationRequestCard } from "@/components/review/information-requests";
import { EmptyState } from "@/components/states/state-views";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Role } from "@/lib/auth/roles";
import type { InvestigationDetail } from "@/lib/domain";
import { formatDateTime } from "@/lib/format";
import type { InformationRequestView } from "@/lib/information/view";
import { AuditHistory } from "./audit-history";
import { CaseHeader } from "./case-header";
import { CaseSection } from "./case-section";
import { CaseTimeline } from "./case-timeline";
import { DecisionBrief } from "./decision-brief";
import { EntityChain } from "./entity-chain";
import { EvidenceList } from "./evidence-list";
import { EvidenceTitles } from "./evidence-ref";
import { ImpactPanel } from "./impact-panel";
import { OperatorAction, type OperatorAvailability } from "./operator-action";
import { ProposedActionCard, type ActionControls } from "./proposed-action-card";
import { SourceExcerptDrawer } from "./source-excerpt-drawer";
import { WhatWeKnow } from "./what-we-know";

const NO_DETAIL_NOTE =
  "Evidence-level detail for this case is not part of the synthetic dataset. Nothing is inferred from its absence: the case may have evidence that this demo does not include.";

type CenterTab = "activity" | "findings" | "impact" | "actions" | "timeline" | "history";

/**
 * Product-details investigation: identity on the left, tabbed activity in the center, related records on the right.
 */
export function CaseWorkspace({
  detail,
  operator,
  actionControls,
  request = null,
  role = "reviewer",
}: {
  detail: InvestigationDetail;
  operator?: OperatorAvailability;
  actionControls?: Omit<ActionControls, "digest"> & { digests?: Record<string, string> };
  /** The open question for this case, if any. */
  request?: InformationRequestView | null;
  role?: Role;
}) {
  const [openEvidenceId, setOpenEvidenceId] = useState<string | null>(null);
  const [centerTab, setCenterTab] = useState<CenterTab>("activity");
  const { case: c, sourceSignal: signal, detailAvailable } = detail;
  const openEvidence = detail.evidence.find((e) => e.id === openEvidenceId) ?? null;
  const titles = useMemo(() => new Map(detail.evidence.map((e) => [e.id, e.title])), [detail.evidence]);
  // Persisted cases carry their run history; fixture cases do not.
  const persisted = detail.runs !== undefined;
  const scope = persisted ? "for this case" : "for this case in the synthetic dataset";
  const linked = detail.linkedSignalIds?.length ?? 0;

  return (
    <EvidenceTitles.Provider value={titles}>
      <div className="investigation-page type-comfortable">
        <DecisionBrief detail={detail} onOpen={setOpenEvidenceId} />
        {request ? (
          <section aria-label="Question for your team">
            <InformationRequestCard request={request} role={role} persisted={persisted} showCaseLink={false} plain />
          </section>
        ) : null}

        <div className="investigation-board">
          <CaseHeader
            c={c}
            deliveryRisk={detail.deliveryRisk ?? null}
            detailAvailable={detailAvailable}
            onOpenTab={(tab) => setCenterTab(tab)}
            actions={persisted && operator?.enabled ? <OperatorAction kind="rerun" id={c.id} availability={operator} /> : null}
          />

          <div className="investigation-main min-w-0">
            <Tabs value={centerTab} onValueChange={(value) => setCenterTab(value as CenterTab)}>
              <TabsList variant="line" className="investigation-center-tabs">
                <TabsTrigger value="activity">Activity</TabsTrigger>
                <TabsTrigger value="findings">
                  <ScanSearch aria-hidden="true" />
                  Findings
                </TabsTrigger>
                <TabsTrigger value="impact">
                  <Gauge aria-hidden="true" />
                  Impact
                </TabsTrigger>
                <TabsTrigger value="actions">
                  <ClipboardList aria-hidden="true" />
                  Actions
                </TabsTrigger>
                <TabsTrigger value="timeline">
                  <Clock3 aria-hidden="true" />
                  Timeline
                </TabsTrigger>
                <TabsTrigger value="history">
                  <History aria-hidden="true" />
                  History
                </TabsTrigger>
              </TabsList>

              <TabsContent value="activity" className="space-y-6 pt-5">
                <CaseSection id="what-happened" title="What happened" icon={Mail}>
                  {signal ? (
                    <article className="investigation-card">
                      <div className="flex items-start gap-3">
                        <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-foreground">{signal.label}</div>
                          <div className="mt-1 text-xs leading-5 text-muted-foreground">
                            {signalSource(signal).name} · {KIND_LABEL[signal.sourceType]} ·{" "}
                            <time dateTime={signal.receivedAt}>{formatDateTime(signal.receivedAt)}</time>
                            {linked > 1 ? ` · ${linked} linked` : ""}
                          </div>
                          <p className="sr-only">A message shows what the sender reported; it is not proof on its own that it happened.</p>
                        </div>
                      </div>
                    </article>
                  ) : (
                    <p className="text-sm leading-6 text-muted-foreground">No source message is linked {scope}.</p>
                  )}
                </CaseSection>

                {detailAvailable ? (
                  <CaseSection id="actions" title="Recommended actions" icon={ClipboardList}>
                    <div className="space-y-3">
                      {detail.actions.length === 0 ? (
                        <p className="text-sm leading-6 text-muted-foreground">{detail.decision ? "No action has been submitted for approval." : "No action is recommended yet."}</p>
                      ) : (
                        detail.actions.map((a) => (
                          <ProposedActionCard
                            key={a.id}
                            action={a}
                            controls={
                              actionControls
                                ? { persisted: actionControls.persisted, role: actionControls.role, digest: actionControls.digests?.[a.id] ?? null }
                                : undefined
                            }
                          />
                        ))
                      )}
                      <p className="sr-only">Recommendations only. Nothing happens until a person with the right role approves it.</p>
                    </div>
                  </CaseSection>
                ) : (
                  <EmptyState title={persisted ? "No completed investigation yet" : "No evidence-level detail in this demo"}>
                    {persisted ? "This investigation has not completed a run yet. Failed attempts are listed in the timeline." : NO_DETAIL_NOTE}
                  </EmptyState>
                )}

                <CaseSection id="activity-history" title="Activity history" icon={Clock3}>
                  <CaseTimeline events={detail.events} limit={6} />
                </CaseSection>
              </TabsContent>

              <TabsContent value="findings" className="pt-5">
                {detailAvailable ? (
                  <CaseSection id="what-we-know" title="What we know" icon={ScanSearch}>
                    <WhatWeKnow claims={detail.claims} conflicts={detail.conflicts} unknowns={detail.unknowns} onOpenEvidence={setOpenEvidenceId} />
                  </CaseSection>
                ) : (
                  <EmptyState title={persisted ? "No completed investigation yet" : "No evidence-level detail in this demo"}>
                    {persisted ? "This investigation has not completed a run yet. Failed attempts are listed in the timeline." : NO_DETAIL_NOTE}
                  </EmptyState>
                )}
              </TabsContent>

              <TabsContent value="impact" className="pt-5">
                {detailAvailable ? (
                  <CaseSection id="impact" title="Impact" icon={Gauge}>
                    {detail.impact || detail.deliveryRisk ? (
                      <ImpactPanel impact={detail.impact ?? null} risk={detail.deliveryRisk ?? null} onOpenEvidence={setOpenEvidenceId} />
                    ) : (
                      <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                        The impact could not be worked out yet: the purchase order, shipment or material in the message was not found in your records. See
                        what is still missing above.
                      </p>
                    )}
                  </CaseSection>
                ) : (
                  <EmptyState title={persisted ? "No completed investigation yet" : "No evidence-level detail in this demo"}>
                    {persisted ? "This investigation has not completed a run yet. Failed attempts are listed in the timeline." : NO_DETAIL_NOTE}
                  </EmptyState>
                )}
              </TabsContent>

              <TabsContent value="actions" className="pt-5">
                <CaseSection id="actions-tab" title="Recommended actions" icon={ClipboardList}>
                  {detailAvailable ? (
                    <div className="space-y-3">
                      {detail.actions.length === 0 ? (
                        <p className="text-sm leading-6 text-muted-foreground">{detail.decision ? "No action has been submitted for approval." : "No action is recommended yet."}</p>
                      ) : (
                        detail.actions.map((a) => (
                          <ProposedActionCard
                            key={a.id}
                            action={a}
                            controls={
                              actionControls
                                ? { persisted: actionControls.persisted, role: actionControls.role, digest: actionControls.digests?.[a.id] ?? null }
                                : undefined
                            }
                          />
                        ))
                      )}
                    </div>
                  ) : (
                    <EmptyState title={persisted ? "No completed investigation yet" : "No evidence-level detail in this demo"}>
                      {persisted ? "This investigation has not completed a run yet. Failed attempts are listed in the timeline." : NO_DETAIL_NOTE}
                    </EmptyState>
                  )}
                </CaseSection>
              </TabsContent>

              <TabsContent value="timeline" className="pt-5">
                <CaseSection id="timeline" title="Timeline" icon={Clock3}>
                  <CaseTimeline events={detail.events} />
                </CaseSection>
              </TabsContent>

              <TabsContent value="history" className="pt-5">
                <CaseSection id="history" title="History" icon={History}>
                  <AuditHistory entries={detail.audit} />
                </CaseSection>
              </TabsContent>
            </Tabs>
          </div>

          <aside aria-label="Related records" className="investigation-related min-w-0">
            {detailAvailable && detail.entities.nodes.length > 0 ? (
              <section className="investigation-related-block">
                <div className="investigation-related-head">
                  <h2>
                    <Workflow aria-hidden="true" className="size-4" />
                    Affected
                  </h2>
                </div>
                <EntityChain nodes={detail.entities.nodes} edges={detail.entities.edges} onOpenEvidence={setOpenEvidenceId} />
              </section>
            ) : null}

            <section className="investigation-related-block">
              <div className="investigation-related-head">
                <h2>
                  <FileText aria-hidden="true" className="size-4" />
                  Sources{detail.evidence.length > 0 ? ` (${detail.evidence.length})` : ""}
                </h2>
              </div>
              {detail.evidence.length === 0 ? (
                <p className="px-1 text-sm leading-6 text-muted-foreground">No evidence items are recorded {scope}.</p>
              ) : (
                <EvidenceList evidence={detail.evidence} onOpen={setOpenEvidenceId} />
              )}
            </section>
          </aside>
        </div>

        <SourceExcerptDrawer evidence={openEvidence} onClose={() => setOpenEvidenceId(null)} />
      </div>
    </EvidenceTitles.Provider>
  );
}
