import {
  attentionItems,
  computeOverviewMetrics,
  sortEventsNewestFirst,
  stageDistribution,
  summarizeStages,
  type AttentionItem,
  type OverviewMetrics,
  type StageSummary,
} from "@/lib/derive";
import {
  caseStateSchema,
  investigationDetailSchema,
  type CaseState,
  type InvestigationCase,
  type InvestigationDetail,
  type InvestigationEvent,
  type SignalRecord,
} from "@/lib/domain";
import { unstable_rethrow } from "next/navigation";
import { canManageOrganization } from "@/lib/auth/roles";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/log";
import { currentMember, getSessionRuntime, NoSessionError, type Runtime } from "@/lib/runtime";
import type { AiExtractionView, AiPanelData } from "@/lib/ai/view";
import type { StoredExtraction } from "@/lib/store/extraction-types";
import { listItemToCase, toInvestigationDetail } from "./cases";
import { toProposedAction } from "@/lib/store/governance-types";
import type { InformationRequestView } from "@/lib/information/view";
import { informationRequestViews } from "./information";

/**
 * Data-access boundary. Every read is scoped to the signed-in user's organization and comes from the configured
 * store. There is no fixture or demo fallback: an unavailable store is an explicit error.
 */

export class AccessDeniedError extends Error {
  constructor(message = "You do not have access to this data.") {
    super(message);
    this.name = "AccessDeniedError";
  }
}
export class DataUnavailableError extends Error {
  /**
   * Text that is safe to show to a user (written by us, never copied from a driver or source error).
   * `message` may contain internals and is never rendered.
   */
  readonly hint: string | null;
  constructor(message = "The data source is unavailable.", hint: string | null = null) {
    super(message);
    this.name = "DataUnavailableError";
    this.hint = hint;
  }
}
export class NotFoundError extends Error {
  constructor(message = "Record not found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

export type Freshness = {
  asOf: string;
  source: string;
  /** true when the data should be treated as possibly out of date. */
  stale: boolean;
  note: string | null;
};

/**
 * Opens the store for the signed-in organization. A configured-but-unreachable store is an explicit error:
 * nothing is substituted (AGENTS.md 8.2, 18).
 */
export async function openStore(): Promise<Runtime> {
  try {
    return await getSessionRuntime();
  } catch (error) {
    // Next's dynamic-rendering and redirect signals must propagate; they are not store failures.
    unstable_rethrow(error);
    if (error instanceof NoSessionError) throw new AccessDeniedError("Sign in to view your organization's data.");
    logEvent("error", "data.store_unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    throw new DataUnavailableError(
      "Signal store unavailable.",
      "The configured signal store is unreachable or misconfigured. No data was substituted. Check DATABASE_URL and run npm run db:migrate.",
    );
  }
}

export function persistedFreshness(mode: Runtime["mode"]): Freshness {
  return {
    asOf: new Date().toISOString(),
    source: mode === "database" ? "organization data in Postgres" : "development store in server memory (resets on restart)",
    stale: false,
    note: null,
  };
}

export function readFailed(error: unknown): never {
  logEvent("error", "data.read_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
  throw new DataUnavailableError(
    "Store read failed.",
    "The store could not be read. No data was substituted. If this follows an upgrade, run npm run db:migrate.",
  );
}

export async function readPersistedCases(rt: Runtime, limit: number): Promise<InvestigationCase[]> {
  try {
    return (await rt.investigations.listCases(rt.tenantId, { limit })).map(listItemToCase);
  } catch (error) {
    readFailed(error);
  }
}

export async function readPersisted(rt: Runtime, limits: { signals: number; events: number }) {
  try {
    const [signals, events] = await Promise.all([
      rt.repo.listSignals(rt.tenantId, { limit: limits.signals }),
      rt.repo.listEvents(rt.tenantId, { limit: limits.events }),
    ]);
    return { signals, events };
  } catch (error) {
    logEvent("error", "data.read_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    throw new DataUnavailableError("Signal store read failed.", "The signal store could not be read. No data was substituted.");
  }
}

function toAiView(x: StoredExtraction): AiExtractionView {
  return {
    id: x.id, signalId: x.signalId, provider: x.provider, model: x.model, promptVersion: x.promptVersion, status: x.status,
    failure: x.failure, fields: x.fields, rejected: x.rejected, comparison: x.comparison, latencyMs: x.latencyMs,
    attempts: x.attempts, inputTokens: x.inputTokens, outputTokens: x.outputTokens, createdAt: x.createdAt,
  };
}

/** Latest AI extraction per signal plus the provider configured now. Throws on read failure (never empty-on-error). */
async function readAiPanel(rt: Runtime, signalIds: readonly string[]): Promise<AiPanelData> {
  const latest = signalIds.length ? await rt.extractions.latestForSignals(rt.tenantId, signalIds) : {};
  return {
    configured: rt.ai.provider ? { label: rt.ai.provider.label } : null,
    bySignal: Object.fromEntries(Object.entries(latest).map(([id, x]) => [id, toAiView(x)])),
  };
}

export const LIFECYCLE_ORDER: readonly CaseState[] = caseStateSchema.options;

export type OverviewData = {
  freshness: Freshness;
  metrics: OverviewMetrics;
  attention: AttentionItem[];
  cases: InvestigationCase[];
  recentSignals: SignalRecord[];
  recentEvents: InvestigationEvent[];
  distribution: Array<{ state: CaseState; count: number }>;
  /** Where each panel's data comes from. */
  sources: { signals: string; events: string; cases: string };
  /** As-of time of the cases behind the metrics. */
  casesAsOf: string;
};

const isImportant = (e: InvestigationEvent) =>
  e.status === "failed" || e.status === "waiting" || e.status === "retrying" || e.stage === "case" || e.stage === "action";

export async function getOverviewData(): Promise<OverviewData> {
  const rt = await openStore();
  const [persisted, cases] = await Promise.all([readPersisted(rt, { signals: 8, events: 200 }), readPersistedCases(rt, 200)]);
  const fresh = persistedFreshness(rt.mode);
  return {
    freshness: fresh,
    metrics: computeOverviewMetrics(cases),
    attention: attentionItems(cases),
    cases,
    recentSignals: persisted.signals,
    recentEvents: persisted.events.filter(isImportant).slice(0, 5),
    distribution: stageDistribution(cases, LIFECYCLE_ORDER),
    sources: { signals: fresh.source, events: fresh.source, cases: fresh.source },
    casesAsOf: fresh.asOf,
  };
}

export type InvestigationList = { freshness: Freshness; cases: InvestigationCase[]; ref: string | null };

export function parseInvestigationRef(search: Record<string, string | string[] | undefined> = {}): string | null {
  const raw = Array.isArray(search.ref) ? search.ref[0] : search.ref;
  const ref = raw?.trim() ?? "";
  return ref.length > 0 ? ref.slice(0, 64) : null;
}

function caseMatchesRef(c: InvestigationCase, ref: string, references: Map<string, Record<string, unknown>>): boolean {
  const needle = ref.trim().toLowerCase();
  if (!needle) return true;
  if (c.id.toLowerCase().includes(needle) || c.title.toLowerCase().includes(needle) || c.summary.toLowerCase().includes(needle)) {
    return true;
  }
  const indexed = references.get(c.id);
  if (!indexed) return false;
  return Object.values(indexed).some((v) => typeof v === "string" && v.toLowerCase() === needle);
}

export async function listInvestigations(search: Record<string, string | string[] | undefined> = {}): Promise<InvestigationList> {
  const ref = parseInvestigationRef(search);
  const rt = await openStore();
  const cases = await readPersistedCases(rt, 500);
  if (!ref) return { freshness: persistedFreshness(rt.mode), cases, ref };
  let references = new Map<string, Record<string, unknown>>();
  try {
    references = new Map((await rt.caseIndex.openCases()).map((r) => [r.caseId, r.references as Record<string, unknown>]));
  } catch (error) {
    readFailed(error);
  }
  return { freshness: persistedFreshness(rt.mode), cases: cases.filter((c) => caseMatchesRef(c, ref, references)), ref };
}

export type InvestigationResult = {
  freshness: Freshness;
  detail: InvestigationDetail;
  actionDigests?: Record<string, string>;
  /** The open question for this case, if any. */
  request?: InformationRequestView | null;
};

/** Linked signals and events read for one persisted case. */
const MAX_DETAIL_SIGNALS = 20;

async function openRequestFor(rt: Runtime, caseId: string, title: string, signals: SignalRecord[]): Promise<InformationRequestView | null> {
  try {
    const open = await rt.informationRequests.findOpen(rt.tenantId, { caseId });
    if (!open) return null;
    const [view] = await informationRequestViews(rt, [open], { signals, caseTitles: new Map([[caseId, title]]) });
    return view ?? null;
  } catch {
    // The case is still shown; the question stays reachable from the review queue.
    return null;
  }
}

export async function getInvestigationDetail(id: string): Promise<InvestigationResult> {
  const rt = await openStore();
  let result: InvestigationResult | null;
  try {
    const record = await rt.investigations.getCase(rt.tenantId, id);
    if (record) {
      const ids = record.links.map((l) => l.signalId).slice(0, MAX_DETAIL_SIGNALS);
      const signals = (await Promise.all(ids.map((sid) => rt.repo.getSignal(rt.tenantId, sid)))).filter((x) => x !== null);
      const batches = await Promise.all(
        [...new Set(signals.map((x) => x.correlationId))].map((correlationId) => rt.repo.listEvents(rt.tenantId, { limit: 200, correlationId })),
      );
      const events = sortEventsNewestFirst([...new Map(batches.flat().map((e) => [e.id, e])).values()]);
      const storedActions = await rt.governance.listActionsForCase(rt.tenantId, record.case.id);
      const detail = toInvestigationDetail(record, signals, events);
      detail.actions = storedActions.map(toProposedAction);
      result = {
        freshness: persistedFreshness(rt.mode),
        detail: investigationDetailSchema.parse(detail),
        actionDigests: Object.fromEntries(storedActions.map((a) => [a.id, a.parameterDigest])),
        request: await openRequestFor(rt, record.case.id, record.case.title, signals),
      };
    } else {
      result = null;
    }
  } catch (error) {
    readFailed(error);
  }
  // "Not found" means not found for this organization; other organizations are never consulted.
  if (!result) throw new NotFoundError(`Investigation ${id} was not found.`);
  return result;
}

export type ActivityData = {
  freshness: Freshness;
  events: InvestigationEvent[];
  stages: StageSummary;
  signals: SignalRecord[];
  /** Events read from the store when the page loaded. */
  mode: "persisted snapshot";
  ai: AiPanelData;
};

export async function getActivityData(): Promise<ActivityData> {
  const rt = await openStore();
  const persisted = await readPersisted(rt, { signals: 200, events: 500 });
  const events = sortEventsNewestFirst(persisted.events);
  let ai: AiPanelData;
  try {
    ai = await readAiPanel(rt, persisted.signals.map((x) => x.id));
  } catch (error) {
    readFailed(error);
  }
  return {
    freshness: persistedFreshness(rt.mode),
    events,
    stages: summarizeStages(events),
    signals: persisted.signals,
    mode: "persisted snapshot",
    ai,
  };
}

export type SubmitAvailability = { enabled: boolean; reason: string | null };

/**
 * Whether "Open investigation" / "Re-run investigation" may be offered. The server actions re-check this
 * and still require a signed-in session.
 */
export function getOperatorAvailability(): SubmitAvailability {
  try {
    const env = getEnv();
    if (!env.ENABLE_OPERATOR_ACTIONS) {
      return { enabled: false, reason: "Operator actions are turned off. Set ENABLE_OPERATOR_ACTIONS=true to enable them." };
    }
    return { enabled: true, reason: null };
  } catch {
    return { enabled: false, reason: "The server configuration is invalid, so operator actions are unavailable." };
  }
}

/** Whether the signed-in user may connect sources and manage organization keys. UI hint only; actions re-check. */
export async function viewerCanManage(): Promise<boolean> {
  try {
    const member = await currentMember();
    return member ? canManageOrganization(member.role) : false;
  } catch {
    return false;
  }
}
