import { toQueryView } from "@/lib/assistant/service";
import type { AiStatus, AssistantQueryView } from "@/lib/assistant/types";
import { canManageOrganization } from "@/lib/auth/roles";
import { currentMember } from "@/lib/runtime";
import type { Freshness } from "./index";
import { AccessDeniedError, openStore, persistedFreshness, readFailed } from "./index";

const HISTORY_LIMIT = 20;
const AUDIT_LIMIT = 50;

export type { AiStatus };


export interface AssistantPageData {
  freshness: Freshness;
  status: AiStatus;
  canManage: boolean;
  /** The viewer's own questions, newest first. */
  history: AssistantQueryView[];
}

export interface AiQueryAuditRow {
  id: string;
  askedBy: string;
  question: string;
  status: "answered" | "failed";
  failure: string | null;
  model: string;
  tools: number;
  durationMs: number;
  createdAt: string;
}

async function memberNames(rt: Awaited<ReturnType<typeof openStore>>): Promise<Map<string, string>> {
  const members = await rt.organizations.listMembers(rt.tenantId);
  return new Map(members.map((m) => [m.id, m.displayName]));
}

export async function getAiStatus(rt: Awaited<ReturnType<typeof openStore>>, names?: Map<string, string>): Promise<AiStatus> {
  const settings = await rt.assistant.getSettings(rt.tenantId);
  const updatedBy = settings?.updatedBy ? ((names ?? (await memberNames(rt))).get(settings.updatedBy) ?? "Former member") : null;
  return {
    configured: rt.chatModel !== null,
    provider: rt.ai.provider?.kind ?? "none",
    remote: rt.chatModel?.remote ?? false,
    model: rt.chatModel?.model ?? null,
    enabled: settings?.enabled ?? false,
    updatedBy,
    updatedAt: settings?.updatedAt ?? null,
  };
}

export async function getAssistantPageData(): Promise<AssistantPageData> {
  const rt = await openStore();
  const member = await currentMember();
  if (!member) throw new AccessDeniedError("Sign in to use Ask AI.");
  try {
    const [status, rows] = await Promise.all([
      getAiStatus(rt),
      rt.assistant.listQueries(rt.tenantId, { userId: member.userId, limit: HISTORY_LIMIT }),
    ]);
    return {
      freshness: persistedFreshness(rt.mode),
      status,
      canManage: canManageOrganization(member.role),
      history: rows.map(toQueryView),
    };
  } catch (error) {
    readFailed(error);
  }
}

/** Every member's questions for the organization. Managers only; returns null for anyone else. */
export async function getAiQueryAudit(): Promise<AiQueryAuditRow[] | null> {
  const member = await currentMember();
  if (!member || !canManageOrganization(member.role)) return null;
  const rt = await openStore();
  try {
    const [rows, names] = await Promise.all([rt.assistant.listQueries(rt.tenantId, { limit: AUDIT_LIMIT }), memberNames(rt)]);
    return rows.map((r) => ({
      id: r.id,
      askedBy: names.get(r.userId) ?? "Former member",
      question: r.question,
      status: r.result ? r.status : "failed",
      failure: r.failureCode,
      model: r.model,
      tools: r.toolNames.length,
      durationMs: r.durationMs,
      createdAt: r.createdAt,
    }));
  } catch (error) {
    readFailed(error);
  }
}
