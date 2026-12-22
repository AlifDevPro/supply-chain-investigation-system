import { beforeEach, describe, expect, it, vi } from "vitest";
import { seedSyntheticSignals } from "@/test/seed-signals";
import type { Runtime } from "@/lib/runtime";
import { depsOf, memoryRuntime as emptyRuntime } from "@/test/memory-runtime";
import { makeConnection } from "@/lib/store/connection-contract";

const { NoSessionError } = vi.hoisted(() => ({ NoSessionError: class NoSessionError extends Error {} }));
type Session = { userId: string; tenantId: string; role: "reviewer" | "procurement" | "manager"; displayName: string; email: string };
const state: { runtime: Promise<Runtime>; session: Session | null } = { runtime: new Promise<Runtime>(() => {}), session: null };
vi.mock("@/lib/runtime", () => ({ getSessionRuntime: () => state.runtime, currentMember: async () => state.session, NoSessionError }));
vi.mock("@/lib/auth/session", () => ({ readSession: async () => state.session }));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  const env = actual.parseEnv({ DATA_SOURCE: "memory" });
  return { ...actual, getEnv: () => env };
});

import {
  AccessDeniedError,
  DataUnavailableError,
  getActivityData,
  getInvestigationDetail,
  getOverviewData,
  listInvestigations,
  NotFoundError,
} from "./index";
import { getAuditPageData, getEvidenceExplorerData, getGraphData, getReportsData, getReviewQueueData, getSettingsData } from "./pages";
import { getIntegrationsData } from "./integrations";

const TENANT = "tenant-demo";
const MANAGER: Session = { userId: "USR-MANAGER", tenantId: TENANT, role: "manager", displayName: "Manager", email: "manager@demo.local" };

async function seededRuntime(): Promise<Runtime> {
  const runtime = await emptyRuntime(TENANT);
  await seedSyntheticSignals(TENANT, { repo: runtime.repo, caseIndex: runtime.caseIndex, investigation: depsOf(runtime) });
  return runtime;
}

function useRuntime(runtime: Promise<Runtime>) {
  state.runtime = runtime;
  state.runtime.catch(() => undefined);
}

beforeEach(() => {
  useRuntime(Promise.reject(new NoSessionError()));
  state.session = MANAGER;
});

describe("session-scoped data source", () => {
  it("requires a signed-in organization and never falls back to sample data", async () => {
    await expect(getOverviewData()).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(listInvestigations()).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(getReviewQueueData()).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("serves persisted events and signals with an honest source label and a snapshot mode", async () => {
    useRuntime(seededRuntime());
    const activity = await getActivityData();
    expect(activity.mode).toBe("persisted snapshot");
    expect(activity.freshness.source).toContain("server memory");
    expect(activity.freshness.stale).toBe(false);
    expect(activity.events.length).toBeGreaterThan(20);
    expect(activity.signals.some((s) => s.processingStatus === "rejected")).toBe(true);
    expect(activity.signals.some((s) => s.processingStatus === "duplicate")).toBe(true);
    expect(activity.signals.some((s) => s.processingStatus === "held_for_review")).toBe(true);
    expect(activity.stages.review.waiting).toBeGreaterThan(0);
    expect(activity.stages.validated.failed).toBe(1);
  });

  it("serves persisted cases on the Overview and says where they come from", async () => {
    useRuntime(seededRuntime());
    const overview = await getOverviewData();
    expect(overview.sources.cases).toContain("server memory");
    expect(overview.recentSignals.length).toBeGreaterThan(0);
    expect(overview.recentEvents.every((e) => e.status === "failed" || e.status === "waiting" || e.stage === "case" || e.stage === "action" || e.status === "retrying")).toBe(true);
    expect(overview.cases.length).toBeGreaterThan(0);
    expect(overview.metrics.shortages.total).toBeGreaterThan(0);
  });

  it("lists persisted cases and maps a case detail with runs, evidence and the README navy example", async () => {
    useRuntime(seededRuntime());
    const { cases } = await listInvestigations();
    const navy = cases.find((c) => c.title.includes("NV-4410"));
    expect(navy).toMatchObject({ impactStatus: "provisional", shortage: { quantity: 5700, unit: "m", status: "provisional" }, requiresReview: true });
    expect(navy?.impactLabel).toBe("Provisional shortage 5,700 m");
    const { detail } = await getInvestigationDetail(navy!.id);
    expect(detail.detailAvailable).toBe(true);
    expect(detail.runs?.[0]?.runNumber).toBe(1);
    expect(detail.evidence.some((e) => e.sourceTable === "purchase_order_lines")).toBe(true);
    expect(detail.deliveryRisk?.arrivalBasis).toBe("reported_delay");
    expect(detail.sourceSignal?.label).toContain("NV-4410");
    expect(detail.audit.map((a) => a.action)).toContain("Case created");
    const trim = cases.find((c) => c.title.includes("PO-77210"));
    expect((await getInvestigationDetail(trim!.id)).detail.linkedSignalIds).toHaveLength(2);
  });

  it("filters investigations by reference and reports unknown cases as not found", async () => {
    useRuntime(seededRuntime());
    const byPo = await listInvestigations({ ref: "PO-77410" });
    expect(byPo.ref).toBe("PO-77410");
    expect(byPo.cases.some((c) => c.title.includes("NV-4410"))).toBe(true);
    expect((await listInvestigations({ ref: "PO-DOES-NOT-EXIST" })).cases).toEqual([]);
    await expect(getInvestigationDetail("INV-2041")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("never shows another organization's data", async () => {
    const seeded = await seededRuntime();
    useRuntime(Promise.resolve({ ...seeded, tenantId: "tenant-other", caseIndex: { openCases: async () => [] } }));
    expect((await listInvestigations()).cases).toEqual([]);
    expect((await getActivityData()).signals).toEqual([]);
  });

  it("shows an empty result for a new organization", async () => {
    useRuntime(emptyRuntime(TENANT, "database"));
    const activity = await getActivityData();
    expect(activity.events).toEqual([]);
    expect(activity.signals).toEqual([]);
    expect(activity.freshness.source).toContain("Postgres");
  });

  it("raises an explicit error when the store is unreachable, without leaking the cause", async () => {
    useRuntime(Promise.reject(new Error("connect ECONNREFUSED db.secret.supabase.co password=hunter2")));
    const failure = await getActivityData().catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(DataUnavailableError);
    expect(JSON.stringify([(failure as Error).message, (failure as DataUnavailableError).hint])).not.toMatch(/hunter2|secret/);
  });

  it("raises an explicit error when reading fails after connecting", async () => {
    const runtime = await emptyRuntime(TENANT, "database");
    runtime.repo.listEvents = async () => {
      throw new Error("relation signal_events does not exist");
    };
    useRuntime(Promise.resolve(runtime));
    const failure = await getActivityData().catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(DataUnavailableError);
    expect(JSON.stringify([(failure as Error).message, (failure as DataUnavailableError).hint])).not.toContain("relation");
  });
});

describe("explore page loaders", () => {
  it("builds the review queue, evidence, graph, reports and audit trail from stored records", async () => {
    useRuntime(seededRuntime());
    const queue = await getReviewQueueData();
    expect(queue.items.some((i) => i.kind === "held_signal")).toBe(true);
    const evidence = await getEvidenceExplorerData();
    expect(evidence.evidence.length).toBeGreaterThan(0);
    const sample = evidence.evidence[0]!;
    const filtered = await getEvidenceExplorerData({ q: sample.sourceRecordId });
    expect(filtered.evidence.length).toBeGreaterThan(0);
    const graph = await getGraphData({ focus: "material", id: "NV-4410" });
    expect(graph.graph.nodes.some((n) => n.id === "material:NV-4410")).toBe(true);
    const reports = await getReportsData({ window: "all" });
    expect(reports.metrics.signalsInWindow).toBeGreaterThan(0);
    const audit = await getAuditPageData();
    expect(audit.rows.length).toBeGreaterThan(0);
  });

  it("leaves report rates unmeasured for an organization with no data", async () => {
    useRuntime(emptyRuntime(TENANT));
    const reports = await getReportsData();
    expect(reports.metrics.duplicateRate.rate).toBeNull();
    expect(reports.metrics.measuredLatency.medianMs).toBeNull();
    expect((await getReviewQueueData()).items).toEqual([]);
  });

  it("shows organization settings with configuration as set or not set, never values", async () => {
    useRuntime(emptyRuntime(TENANT));
    const s = await getSettingsData();
    expect(s.organization.id).toBe(TENANT);
    expect(s.canManage).toBe(true);
    expect(["set", "not set"]).toContain(s.encryptionKey);
    expect(s.ruleVersions.triage).toBe("triage.v1");
  });
});

describe("integrations loader", () => {
  it("lists current connections without tokens or cursors, with their runs", async () => {
    const runtime = await emptyRuntime(TENANT);
    await runtime.connections.insert(makeConnection(TENANT, "CON-0123456789abcdef", { createdBy: "USR-MANAGER", syncCursor: "secret-cursor" }));
    await runtime.connections.insert(makeConnection(TENANT, "CON-fedcba9876543210", { createdBy: "USR-MANAGER", accountLabel: "old@example.com" }));
    await runtime.connections.revoke(TENANT, "CON-fedcba9876543210", "2026-10-24T10:00:00.000Z");
    useRuntime(Promise.resolve(runtime));

    const data = await getIntegrationsData({ connected: "CON-0123456789abcdef" });
    expect(data.connections).toHaveLength(1);
    expect(data.connections[0]).toMatchObject({ id: "CON-0123456789abcdef", provider: "gmail", gmailLabel: "Suppliers", connectedBy: "Demo manager" });
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("v1.aaa.bbb.ccc");
    expect(serialized).not.toContain("secret-cursor");
    expect(data.notice).toEqual({ kind: "connected", code: "CON-0123456789abcdef" });
    expect(data.canManage).toBe(true);
  });

  it("only echoes known notice codes", async () => {
    useRuntime(emptyRuntime(TENANT));
    expect((await getIntegrationsData({ error: "<script>" })).notice).toBeNull();
    expect((await getIntegrationsData({ error: "denied" })).notice).toEqual({ kind: "error", code: "denied" });
  });

  it("tells non-managers they cannot manage sources", async () => {
    state.session = { ...MANAGER, userId: "USR-REVIEWER", role: "reviewer" };
    useRuntime(emptyRuntime(TENANT));
    expect((await getIntegrationsData()).canManage).toBe(false);
  });
});
