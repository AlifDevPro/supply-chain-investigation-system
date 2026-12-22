/**
 * Test-only: page view models built from the validated SYNTHETIC fixtures, so component tests can render
 * realistic content without a session or a store. Production code has no fixture path.
 */
import { z } from "zod";
import { attentionItems, computeOverviewMetrics, sortEventsNewestFirst, stageDistribution, summarizeStages } from "@/lib/derive";
import {
  caseSchema,
  investigationDetailSchema,
  investigationEventSchema,
  signalSchema,
  type InvestigationDetail,
} from "@/lib/domain";
import { LIFECYCLE_ORDER, type ActivityData, type Freshness, type OverviewData } from "@/lib/data";
import { signalToRecord } from "@/lib/data/records";
import { cases as rawCases, events as rawEvents, signals as rawSignals, SNAPSHOT_AT } from "./fixtures/dataset";
import {
  actions2041,
  audit2041,
  claims2041,
  conflicts2041,
  entityEdges2041,
  entityNodes2041,
  evidence2041,
  impact2041,
  signal2041,
  unknowns2041,
} from "./fixtures/investigation-2041";

const SOURCE = "synthetic test fixture";

export const fixtureFreshness: Freshness = { asOf: SNAPSHOT_AT, source: SOURCE, stale: false, note: null };

function load() {
  const cases = z.array(caseSchema).parse(rawCases);
  const events = z.array(investigationEventSchema).parse(rawEvents);
  const signals = z.array(signalSchema).parse(rawSignals);
  return { cases, events, signals };
}

const isImportant = (e: { status: string; stage: string }) =>
  e.status === "failed" || e.status === "waiting" || e.status === "retrying" || e.stage === "case" || e.stage === "action";

export function fixtureOverview(): OverviewData {
  const s = load();
  return {
    freshness: fixtureFreshness,
    metrics: computeOverviewMetrics(s.cases),
    attention: attentionItems(s.cases),
    cases: s.cases,
    recentSignals: [...s.signals]
      .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
      .slice(0, 8)
      .map(signalToRecord),
    recentEvents: sortEventsNewestFirst(s.events).filter(isImportant).slice(0, 5),
    distribution: stageDistribution(s.cases, LIFECYCLE_ORDER),
    sources: { signals: SOURCE, events: SOURCE, cases: SOURCE },
    casesAsOf: SNAPSHOT_AT,
  };
}

export function fixtureActivity(): ActivityData {
  const s = load();
  const events = sortEventsNewestFirst(s.events);
  return {
    freshness: fixtureFreshness,
    events,
    stages: summarizeStages(events),
    signals: s.signals.map(signalToRecord),
    mode: "persisted snapshot",
    ai: { configured: null, bySignal: {} },
  };
}

/** INV-2041 has full detail; other fixture cases are returned without evidence, as an honest "no detail" case. */
export function fixtureDetail(id: string): InvestigationDetail {
  const s = load();
  const c = s.cases.find((x) => x.id === id);
  if (!c) throw new Error(`Fixture ${id} missing`);
  if (id === "INV-2041") {
    return investigationDetailSchema.parse({
      case: c,
      detailAvailable: true,
      sourceSignal: signal2041,
      evidence: evidence2041,
      claims: claims2041,
      impact: impact2041,
      unknowns: unknowns2041,
      conflicts: conflicts2041,
      entities: { nodes: entityNodes2041, edges: entityEdges2041 },
      actions: actions2041,
      events: s.events.filter((e) => e.caseId === "INV-2041" || e.signalId === "SIG-8841"),
      audit: audit2041,
    } satisfies InvestigationDetail);
  }
  return {
    case: c,
    detailAvailable: false,
    sourceSignal: s.signals.find((sig) => sig.caseId === id) ?? null,
    evidence: [],
    claims: [],
    impact: null,
    unknowns: [],
    conflicts: [],
    entities: { nodes: [], edges: [] },
    actions: [],
    events: s.events.filter((e) => e.caseId === id),
    audit: [],
  };
}
