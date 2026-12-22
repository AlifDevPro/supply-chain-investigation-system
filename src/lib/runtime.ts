import "server-only";
import { cache } from "react";
import { createAiConfig, type AiConfig } from "@/lib/ai/config";
import type { ChatModel } from "@/lib/ai/chat";
import { OpenAiChatModel } from "@/lib/ai/openai";
import { DEFAULT_LIMITS } from "@/lib/assistant/engine";
import type { AssistantServiceDeps } from "@/lib/assistant/service";
import type { AssistantRepository } from "@/lib/store/assistant-types";
import { InMemoryAssistantRepository } from "@/lib/store/memory-assistant";
import { PostgresAssistantRepository } from "@/lib/store/postgres-assistant";
import { createPostgresClient } from "@/lib/db/postgres-client";
import { readSession, SessionError, type SessionUser } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { FixedWindowRateLimiter } from "@/lib/ingestion/rate-limit";
import type { CaseReferenceSource } from "@/lib/ingestion/triage";
import type { BusinessRecordReader } from "@/lib/investigation/reader";
import type { InvestigationDeps } from "@/lib/investigation/run";
import type { ExtractionRepository } from "@/lib/store/extraction-types";
import type { InvestigationRepository } from "@/lib/store/investigation-types";
import {
  InMemoryExtractionRepository,
  InMemoryInvestigationRepository,
  InMemorySignalRepository,
  MemoryDb,
} from "@/lib/store/memory";
import type { BusinessRecordCatalog, StoreInspector } from "@/lib/store/catalog-types";
import type { GovernanceRepository } from "@/lib/store/governance-types";
import type { IntegrationRepository } from "@/lib/store/integration-types";
import { InMemoryGovernanceRepository } from "@/lib/store/memory-governance";
import { InMemoryIntegrationRepository } from "@/lib/store/memory-integrations";
import { InMemoryBusinessRecordReader } from "@/lib/store/memory-records";
import { InMemoryOrganizationRepository } from "@/lib/store/memory-organizations";
import type { OrganizationRepository } from "@/lib/store/organization-types";
import { PostgresOrganizationRepository } from "@/lib/store/postgres-organizations";
import { PostgresSignalRepository } from "@/lib/store/postgres";
import { PostgresBusinessRecordCatalog, PostgresStoreInspector } from "@/lib/store/postgres-catalog";
import { PostgresExtractionRepository } from "@/lib/store/postgres-extractions";
import { PostgresGovernanceRepository } from "@/lib/store/postgres-governance";
import { PostgresIntegrationRepository } from "@/lib/store/postgres-integrations";
import { PostgresInvestigationRepository } from "@/lib/store/postgres-investigations";
import { PostgresBusinessRecordReader } from "@/lib/store/postgres-records";
import type { SignalRepository } from "@/lib/store/types";
import type { BusinessRecordWriter } from "@/lib/store/business-dataset";
import type { ConnectionRepository } from "@/lib/store/connection-types";
import { InMemoryConnectionRepository } from "@/lib/store/memory-connections";
import { PostgresConnectionRepository } from "@/lib/store/postgres-connections";
import { PostgresBusinessRecordWriter } from "@/lib/store/postgres-records";
import { createTokenVault, type TokenVault } from "@/lib/integrations/crypto";
import type { ConnectionServiceDeps, SyncDeps } from "@/lib/integrations/connections";
import { createOAuthClientResolver, platformClients, type OAuthClientResolver } from "@/lib/integrations/oauth-clients";

export type StoreMode = "memory" | "database";

/** Shared repositories and configuration. Holds no tenant: every request scopes it with `forTenant`. */
export interface BaseRuntime {
  mode: StoreMode;
  repo: SignalRepository;
  investigations: InvestigationRepository;
  reader: BusinessRecordReader;
  catalog: BusinessRecordCatalog;
  inspector: StoreInspector | null;
  extractions: ExtractionRepository;
  governance: GovernanceRepository;
  integrations: IntegrationRepository;
  organizations: OrganizationRepository;
  connections: ConnectionRepository;
  /** Writes business records reported by connected sources. */
  records: BusinessRecordWriter;
  /** Null when INTEGRATIONS_ENCRYPTION_KEY is not set: connecting sources is then unavailable. */
  vault: TokenVault | null;
  ai: AiConfig;
  assistant: AssistantRepository;
  /** Null when OPENAI_API_KEY / OPENAI_MODEL are not set: the assistant then reports "not configured". */
  chatModel: ChatModel | null;
}

/** A runtime bound to one organization. The tenant always comes from a verified session or API key. */
export interface Runtime extends BaseRuntime {
  tenantId: string;
  caseIndex: CaseReferenceSource;
}

interface Globals {
  __sciRuntime?: Promise<BaseRuntime>;
  __sciRuntimeGen?: number;
  __sciIngestLimiter?: FixedWindowRateLimiter;
  __sciAuthFailLimiter?: FixedWindowRateLimiter;
  __sciLoginLimiter?: FixedWindowRateLimiter;
  __sciSignupLimiter?: FixedWindowRateLimiter;
  __sciOperatorLimiter?: FixedWindowRateLimiter;
  __sciMcpLimiter?: FixedWindowRateLimiter;
  __sciConnectorLimiter?: FixedWindowRateLimiter;
  __sciAssistantLimiter?: FixedWindowRateLimiter;
}
const g = globalThis as unknown as Globals;

/** Bump when `Runtime` gains fields so a long-lived dev process does not keep a stale singleton. */
const RUNTIME_CACHE_GEN = 8;
if (g.__sciRuntimeGen !== RUNTIME_CACHE_GEN) {
  g.__sciRuntime = undefined;
  g.__sciRuntimeGen = RUNTIME_CACHE_GEN;
}

export function forTenant(base: BaseRuntime, tenantId: string): Runtime {
  if (!tenantId) throw new Error("A tenant is required.");
  return {
    ...base,
    tenantId,
    caseIndex: { openCases: () => base.investigations.openCaseReferences(tenantId) },
  };
}

export function investigationDeps(runtime: BaseRuntime): InvestigationDeps {
  return {
    signals: runtime.repo,
    investigations: runtime.investigations,
    reader: runtime.reader,
    extraction: { signals: runtime.repo, extractions: runtime.extractions, ai: runtime.ai },
    governance: runtime.governance,
  };
}

async function create(): Promise<BaseRuntime> {
  const env = getEnv();
  const ai = createAiConfig(env);
  const vault = createTokenVault(env.INTEGRATIONS_ENCRYPTION_KEY);
  const chatModel = env.OPENAI_API_KEY && env.OPENAI_MODEL ? new OpenAiChatModel(env.OPENAI_API_KEY, env.OPENAI_MODEL) : null;
  if (env.DATA_SOURCE === "memory") {
    const db = new MemoryDb();
    const reader = new InMemoryBusinessRecordReader();
    return {
      mode: "memory",
      repo: new InMemorySignalRepository(db),
      investigations: new InMemoryInvestigationRepository(db),
      reader,
      catalog: reader,
      inspector: null,
      extractions: new InMemoryExtractionRepository(db),
      governance: new InMemoryGovernanceRepository(db),
      integrations: new InMemoryIntegrationRepository(db),
      organizations: new InMemoryOrganizationRepository(db),
      connections: new InMemoryConnectionRepository(db),
      records: reader,
      vault,
      ai,
      assistant: new InMemoryAssistantRepository(db),
      chatModel,
    };
  }
  const client = createPostgresClient(env.DATABASE_URL!, { max: env.DATABASE_POOL_MAX });
  return {
    mode: "database",
    repo: new PostgresSignalRepository(client),
    investigations: new PostgresInvestigationRepository(client),
    reader: new PostgresBusinessRecordReader(client),
    catalog: new PostgresBusinessRecordCatalog(client),
    inspector: new PostgresStoreInspector(client),
    extractions: new PostgresExtractionRepository(client),
    governance: new PostgresGovernanceRepository(client),
    integrations: new PostgresIntegrationRepository(client),
    organizations: new PostgresOrganizationRepository(client),
    connections: new PostgresConnectionRepository(client),
    records: new PostgresBusinessRecordWriter(client),
    vault,
    ai,
    assistant: new PostgresAssistantRepository(client),
    chatModel,
  };
}

export function mcpHostDeps(runtime: Runtime) {
  return {
    tenantId: runtime.tenantId,
    reader: runtime.reader,
    integrations: runtime.integrations,
    signals: runtime.repo,
    timeoutMs: getEnv().MCP_TOOL_TIMEOUT_MS,
  };
}

export function getMcpLimiter() {
  g.__sciMcpLimiter ??= new FixedWindowRateLimiter(60, 60_000);
  return g.__sciMcpLimiter;
}

/** Ask AI questions per member per minute. */
export function getAssistantLimiter() {
  g.__sciAssistantLimiter ??= new FixedWindowRateLimiter(10, 60_000);
  return g.__sciAssistantLimiter;
}

/** Assistant dependencies for one organization. Tools read only `runtime.tenantId`. */
export function assistantServiceDeps(runtime: Runtime): AssistantServiceDeps {
  return {
    assistant: runtime.assistant,
    signals: runtime.repo,
    model: runtime.chatModel,
    tools: {
      tenantId: runtime.tenantId,
      reader: runtime.reader,
      investigations: runtime.investigations,
      signals: runtime.repo,
      governance: runtime.governance,
      now: new Date(),
    },
    limits: { ...DEFAULT_LIMITS, turnTimeoutMs: getEnv().OPENAI_TIMEOUT_MS },
  };
}

export function getConnectorLimiter() {
  g.__sciConnectorLimiter ??= new FixedWindowRateLimiter(6, 60_000);
  return g.__sciConnectorLimiter;
}

export function getRuntime(): Promise<BaseRuntime> {
  if (!g.__sciRuntime) {
    const started = create();
    g.__sciRuntime = started;
    started.catch(() => {
      if (g.__sciRuntime === started) g.__sciRuntime = undefined;
    });
  }
  return g.__sciRuntime;
}

/** The runtime scoped to one organization. Callers pass a tenant taken from a verified session or API key. */
export async function getTenantRuntime(tenantId: string): Promise<Runtime> {
  return forTenant(await getRuntime(), tenantId);
}

export class NoSessionError extends Error {}

/**
 * The signed-in member, re-read from the store once per request. The cookie only proves who signed in: a removed
 * member (disabled) or a deleted account gets null, and the role and name always come from the database.
 */
export const currentMember = cache(async (): Promise<SessionUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const runtime = await getRuntime();
  const stored = await runtime.governance.getUserById(session.tenantId, session.userId);
  if (!stored || stored.disabledAt) return null;
  return { ...session, role: stored.role, displayName: stored.displayName, email: stored.email };
});

/** Like `currentMember`, for server actions: throws SessionError when there is no active member. */
export async function requireMember(): Promise<SessionUser> {
  const member = await currentMember();
  if (!member) throw new SessionError("Sign in required.");
  return member;
}

/** The runtime for the signed-in member's organization. Throws NoSessionError without an active member. */
export async function getSessionRuntime(): Promise<Runtime> {
  const member = await currentMember();
  if (!member) throw new NoSessionError("Sign in required.");
  return forTenant(await getRuntime(), member.tenantId);
}

/** Account stores for sign-in and sign-up (no tenant: the account decides the organization). */
export async function getAccountStores(): Promise<{ governance: GovernanceRepository; orgs: OrganizationRepository }> {
  const runtime = await getRuntime();
  return { governance: runtime.governance, orgs: runtime.organizations };
}

export function getLimiters() {
  g.__sciIngestLimiter ??= new FixedWindowRateLimiter(30, 60_000);
  g.__sciAuthFailLimiter ??= new FixedWindowRateLimiter(60, 60_000);
  return { limiter: g.__sciIngestLimiter, authFailureLimiter: g.__sciAuthFailLimiter };
}

export function getLoginLimiter() {
  g.__sciLoginLimiter ??= new FixedWindowRateLimiter(10, 60_000);
  return g.__sciLoginLimiter;
}

export function getSignupLimiter() {
  g.__sciSignupLimiter ??= new FixedWindowRateLimiter(5, 60_000);
  return g.__sciSignupLimiter;
}

export function getOperatorLimiter() {
  g.__sciOperatorLimiter ??= new FixedWindowRateLimiter(10, 60_000);
  return g.__sciOperatorLimiter;
}

/** The organization's own OAuth app when saved, otherwise the platform app from the server environment. */
export function oauthClientResolver(runtime: BaseRuntime): OAuthClientResolver {
  return createOAuthClientResolver({ platform: platformClients(getEnv()), orgs: runtime.organizations, vault: runtime.vault });
}

/** Dependencies for connecting and disconnecting sources; null when no token encryption key is configured. */
export function connectionServiceDeps(runtime: BaseRuntime): ConnectionServiceDeps | null {
  if (!runtime.vault) return null;
  return { connections: runtime.connections, signals: runtime.repo, vault: runtime.vault, clients: oauthClientResolver(runtime) };
}

/** Dependencies for syncing a tenant's connection through the ingest pipeline. */
export function connectionSyncDeps(runtime: Runtime): SyncDeps | null {
  const base = connectionServiceDeps(runtime);
  if (!base) return null;
  return {
    ...base,
    integrations: runtime.integrations,
    records: runtime.records,
    reader: runtime.reader,
    pipeline: { repo: runtime.repo, caseIndex: runtime.caseIndex, investigation: investigationDeps(runtime) },
  };
}
