import { EXTRACTION_PROMPT_VERSION } from "@/lib/ai/extraction-schema";
import {
  auditTrail,
  buildReviewQueue,
  catalogGraph,
  computeReportMetrics,
  expandableNodeIds,
  focusGraph,
  graphFocusOptions,
  parseReportWindow,
  reportDataSourceLabel,
  signalMentionEdges,
  type AuditRow,
  type GraphFocusKind,
  type ReportMetrics,
  type ReportWindow,
  type ReviewQueueItem,
  type SignalMentionRefs,
  type SupplyGraph,
} from "@/lib/derive";
import type { EvidenceItem, InvestigationEvent, SignalRecord } from "@/lib/domain";
import { invitationStatus } from "@/lib/auth/members";
import { getEnv } from "@/lib/env";
import { currentMember } from "@/lib/runtime";
import { TRIAGE_VERSION } from "@/lib/ingestion/triage";
import { RULE_VERSIONS } from "@/lib/investigation/investigate";
import type { StoreInspection } from "@/lib/store/catalog-types";
import type { InformationRequestRow } from "@/lib/store/information-types";
import type { InformationRequestView } from "@/lib/information/view";
import { informationRequestViews } from "./information";
import type { Freshness } from "./index";
import { getAiStatus, type AiStatus } from "./assistant";
import { openStore, persistedFreshness, readFailed, readPersisted, readPersistedCases, viewerCanManage } from "./index";

const MAX_MENTION_SIGNALS = 100;

async function loadSignalMentions(signalIds: readonly string[]): Promise<SignalMentionRefs[]> {
  const rt = await openStore();
  const mentions: SignalMentionRefs[] = [];
  for (const id of signalIds.slice(0, MAX_MENTION_SIGNALS)) {
    try {
      const full = await rt.repo.getSignal(rt.tenantId, id);
      if (full?.normalized?.references) mentions.push(full.normalized.references);
    } catch {
      /* skip unreadable row */
    }
  }
  return mentions;
}

function evidenceMatchesQuery(e: EvidenceItem, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return (
    e.sourceRecordId.toLowerCase().includes(needle) ||
    e.title.toLowerCase().includes(needle) ||
    e.excerpt.toLowerCase().includes(needle) ||
    (e.sourceTable?.toLowerCase().includes(needle) ?? false) ||
    e.caseId.toLowerCase().includes(needle)
  );
}

async function browse() {
  const rt = await openStore();
  try {
    const [{ signals, events }, cases, catalog, extractions] = await Promise.all([
      readPersisted(rt, { signals: 500, events: 500 }),
      readPersistedCases(rt, 200),
      rt.catalog.snapshot(rt.tenantId),
      rt.extractions.listExtractions(rt.tenantId, { limit: 200 }),
    ]);
    return { rt, freshness: persistedFreshness(rt.mode), signals, events, cases, catalog, extractions, mode: rt.mode, inspector: rt.inspector };
  } catch (error) {
    readFailed(error);
  }
}

export type ReviewQueueData = {
  freshness: Freshness;
  items: ReviewQueueItem[];
  /** Open questions for the team, newest first. */
  requests: InformationRequestView[];
  persisted: boolean;
};

export async function getReviewQueueData(): Promise<ReviewQueueData> {
  const data = await browse();
  let closed = new Set<string>();
  let open: InformationRequestRow[] = [];
  try {
    [closed, open] = await Promise.all([
      data.rt.governance.closedSignalIds(data.rt.tenantId).then((ids) => new Set(ids)),
      data.rt.informationRequests.list(data.rt.tenantId, { status: "open", limit: 50 }),
    ]);
  } catch (error) {
    readFailed(error);
  }
  const requests = await informationRequestViews(data.rt, open, {
    signals: data.signals,
    caseTitles: new Map(data.cases.map((c) => [c.id, c.title])),
  });
  // A held signal with an open question is shown once, as the question: answering it also opens the investigation.
  const asked = new Set(open.flatMap((r) => (r.signalId && !r.caseId ? [r.signalId] : [])));
  return {
    freshness: data.freshness,
    items: buildReviewQueue(data.signals.filter((s) => !asked.has(s.id)), data.cases, data.freshness.asOf, closed),
    requests,
    persisted: true,
  };
}

export type EvidenceExplorerData = { freshness: Freshness; evidence: EvidenceItem[]; query: string | null; caseTitles: Record<string, string> };

export function parseEvidenceQuery(search: Record<string, string | string[] | undefined> = {}): string | null {
  const raw = Array.isArray(search.q) ? search.q[0] : search.q;
  const q = raw?.trim() ?? "";
  return q.length > 0 ? q.slice(0, 120) : null;
}

export async function getEvidenceExplorerData(search: Record<string, string | string[] | undefined> = {}): Promise<EvidenceExplorerData> {
  const query = parseEvidenceQuery(search);
  const filter = (rows: EvidenceItem[]) => (query ? rows.filter((e) => evidenceMatchesQuery(e, query)) : rows);
  const rt = await openStore();
  try {
    const [rows, cases] = await Promise.all([rt.investigations.listEvidence(rt.tenantId, { limit: 200 }), rt.investigations.listCases(rt.tenantId, { limit: 200 })]);
    const caseTitles = Object.fromEntries(cases.map((c) => [c.case.id, c.case.title]));
    return { freshness: persistedFreshness(rt.mode), evidence: filter(rows), query, caseTitles };
  } catch (error) {
    readFailed(error);
  }
}

export type GraphData = {
  freshness: Freshness;
  graph: SupplyGraph;
  options: Array<{ kind: GraphFocusKind; id: string; label: string }>;
  focus: { kind: GraphFocusKind; id: string } | null;
  expanded: string[];
  expandable: string[];
  truncated: boolean;
};

export function parseGraphFocus(search: Record<string, string | string[] | undefined>): { kind: GraphFocusKind; id: string } | null {
  const kind = Array.isArray(search.focus) ? search.focus[0] : search.focus;
  const id = Array.isArray(search.id) ? search.id[0] : search.id;
  if (kind === "all" || !kind) return { kind: "all", id: "all" };
  if ((kind === "material" || kind === "purchase_order") && id) return { kind, id };
  return { kind: "all", id: "all" };
}

export function parseExpanded(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(",") : (value ?? "");
  return raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20);
}

export async function getGraphData(search: Record<string, string | string[] | undefined> = {}): Promise<GraphData> {
  const data = await browse();
  const focus = parseGraphFocus(search);
  const expanded = parseExpanded(search.expand);
  const mentions = await loadSignalMentions(data.signals.map((s) => s.id));
  const inferred = signalMentionEdges(mentions, data.catalog);
  const full = catalogGraph(data.catalog, inferred);
  const graph = focusGraph(full, focus, expanded);
  return {
    freshness: data.freshness,
    graph,
    options: graphFocusOptions(data.catalog),
    focus,
    expanded,
    expandable: graph.focused ? expandableNodeIds(full, graph) : [],
    truncated: data.catalog.truncated,
  };
}

export type ReportsData = {
  freshness: Freshness;
  metrics: ReportMetrics;
  window: ReportWindow;
  /** Honest description of where the numbers come from. */
  sourceLabel: string;
};

export async function getReportsData(search: Record<string, string | string[] | undefined> = {}): Promise<ReportsData> {
  const data = await browse();
  const window = parseReportWindow(search.window);
  let findings: Array<{ unknowns: number; conflicts: number }> = [];
  try {
    const items = await data.rt.investigations.listCases(data.rt.tenantId, { limit: 200 });
    findings = items.map((i) => ({ unknowns: i.latest?.unknowns ?? 0, conflicts: i.latest?.conflicts ?? 0 }));
  } catch (error) {
    readFailed(error);
  }
  return {
    freshness: data.freshness,
    window,
    sourceLabel: reportDataSourceLabel(data.mode),
    metrics: computeReportMetrics({
      window,
      now: new Date(data.freshness.asOf),
      signals: data.signals,
      events: data.events,
      cases: data.cases,
      findings,
      extractions: data.extractions,
    }),
  };
}

export type AuditPageData = {
  freshness: Freshness;
  rows: AuditRow[];
  inspection: StoreInspection | null;
  storeMode: string;
};

export async function getAuditPageData(): Promise<AuditPageData> {
  const data = await browse();
  let inspection: StoreInspection | null = null;
  if (data.inspector) {
    try {
      inspection = await data.inspector.inspect();
    } catch (error) {
      readFailed(error);
    }
  }
  return { freshness: data.freshness, rows: auditTrail(data.events), inspection, storeMode: data.mode };
}

export type SettingsData = {
  freshness: Freshness;
  organization: { id: string; name: string; slug: string | null; createdAt: string };
  members: Array<{ id: string; displayName: string; email: string; role: string; signIn: string; disabled: boolean }>;
  apiKeys: Array<{ id: string; kind: "ingest" | "mcp"; label: string; createdAt: string; revokedAt: string | null }>;
  /** Open invites only. Tokens are never stored, so no link can be shown again. */
  invitations: Array<{ id: string; role: string; email: string | null; createdAt: string; expiresAt: string }>;
  viewerId: string | null;
  canManage: boolean;
  dataSource: string;
  sessionSecret: "set" | "not set";
  googleSignIn: "set" | "not set";
  zohoOAuth: "set" | "not set";
  encryptionKey: "set" | "not set";
  enableOperatorActions: boolean;
  aiProvider: string;
  ollamaModel: "set" | "not set";
  ollamaBaseUrl: string;
  aiTimeoutMs: number;
  aiMaxRetries: number;
  mcpTimeoutMs: number;
  ruleVersions: Record<string, string>;
  ai: AiStatus;
};

export async function getSettingsData(): Promise<SettingsData> {
  const rt = await openStore();
  const env = getEnv();
  const now = new Date();
  let org;
  let members;
  let keys;
  let invites;
  let ai;
  try {
    [org, members, keys, invites] = await Promise.all([
      rt.organizations.getOrganization(rt.tenantId),
      rt.organizations.listMembers(rt.tenantId),
      rt.organizations.listApiKeys(rt.tenantId),
      rt.organizations.listInvitations(rt.tenantId),
    ]);
    ai = await getAiStatus(rt, new Map(members.map((m) => [m.id, m.displayName])));
  } catch (error) {
    readFailed(error);
  }
  return {
    freshness: persistedFreshness(rt.mode),
    organization: {
      id: rt.tenantId,
      name: org?.name ?? rt.tenantId,
      slug: org?.slug ?? null,
      createdAt: org?.createdAt ?? new Date(0).toISOString(),
    },
    members: members.map((m) => ({
      id: m.id,
      displayName: m.displayName,
      email: m.email,
      role: m.role,
      signIn: [m.passwordHash ? "password" : null, m.googleSub ? "Google" : null].filter(Boolean).join(" + "),
      disabled: Boolean(m.disabledAt),
    })),
    apiKeys: keys.map((k) => ({ id: k.id, kind: k.kind, label: k.label, createdAt: k.createdAt, revokedAt: k.revokedAt })),
    invitations: invites
      .filter((i) => invitationStatus(i, now) === "pending")
      .map((i) => ({ id: i.id, role: i.role, email: i.email, createdAt: i.createdAt, expiresAt: i.expiresAt })),
    viewerId: (await currentMember().catch(() => null))?.userId ?? null,
    canManage: await viewerCanManage(),
    dataSource: env.DATA_SOURCE,
    sessionSecret: env.SESSION_SECRET ? "set" : "not set",
    googleSignIn: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "set" : "not set",
    zohoOAuth: env.ZOHO_CLIENT_ID && env.ZOHO_CLIENT_SECRET ? "set" : "not set",
    encryptionKey: env.INTEGRATIONS_ENCRYPTION_KEY ? "set" : "not set",
    enableOperatorActions: env.ENABLE_OPERATOR_ACTIONS,
    aiProvider: env.AI_PROVIDER,
    ollamaModel: env.OLLAMA_MODEL ? "set" : "not set",
    ollamaBaseUrl: env.OLLAMA_BASE_URL,
    aiTimeoutMs: env.AI_TIMEOUT_MS,
    aiMaxRetries: env.AI_MAX_RETRIES,
    mcpTimeoutMs: env.MCP_TOOL_TIMEOUT_MS,
    ruleVersions: {
      triage: TRIAGE_VERSION,
      ...RULE_VERSIONS,
      extraction: EXTRACTION_PROMPT_VERSION,
    },
    ai,
  };
}

export type { SignalRecord, InvestigationEvent, EvidenceItem };
