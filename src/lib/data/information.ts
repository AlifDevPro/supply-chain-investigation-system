import "server-only";
import { KIND_LABEL, signalSource } from "@/components/activity/feed";
import type { SignalRecord } from "@/lib/domain";
import { INFORMATION_SOURCE_SYSTEM } from "@/lib/information/gaps";
import {
  toInformationRequestView,
  toInformationSuggestion,
  type InformationRequestView,
  type InformationSourceView,
  type NotificationSummary,
} from "@/lib/information/view";
import type { Runtime } from "@/lib/runtime";
import type { InformationRequestRow } from "@/lib/store/information-types";

type Reader = Pick<Runtime, "tenantId" | "repo" | "investigations" | "extractions">;

/** The first non-answer signal of a case among already loaded signals; the message the case started from. */
function originSignalId(caseId: string, signals: readonly SignalRecord[]): string | null {
  let best: SignalRecord | null = null;
  for (const s of signals) {
    if (s.caseId !== caseId || s.sourceSystem === INFORMATION_SOURCE_SYSTEM) continue;
    if (!best || s.receivedAt < best.receivedAt) best = s;
  }
  return best?.id ?? null;
}

async function messageView(rt: Reader, signalId: string | null): Promise<InformationSourceView | null> {
  if (!signalId) return null;
  try {
    const s = await rt.repo.getSignal(rt.tenantId, signalId);
    if (!s) return null;
    return {
      source: signalSource(s),
      kind: s.sourceType ? KIND_LABEL[s.sourceType] : null,
      label: s.label ?? "Message without a subject",
      receivedAt: s.receivedAt,
      excerpt: s.normalized?.excerpt ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Open questions with the message each one is about. Tenant-scoped through `rt`; one signal read per request.
 * `signals` and `caseTitles` are what the caller already loaded, used to find a case's first message.
 */
export async function informationRequestViews(
  rt: Reader,
  rows: readonly InformationRequestRow[],
  context: { signals: readonly SignalRecord[]; caseTitles: ReadonlyMap<string, string> },
): Promise<InformationRequestView[]> {
  const targets = rows.map((r) => r.signalId ?? (r.caseId ? originSignalId(r.caseId, context.signals) : null));
  const ids = [...new Set(targets.filter((id): id is string => id !== null))];
  let extractions: Awaited<ReturnType<Reader["extractions"]["latestForSignals"]>> = {};
  try {
    if (ids.length) extractions = await rt.extractions.latestForSignals(rt.tenantId, ids);
  } catch {
    // Suggestions are optional; the questions are still shown.
  }
  return Promise.all(
    rows.map(async (r, i) => {
      const target = targets[i] ?? null;
      const message = await messageView(rt, target);
      const title = r.caseId ? (context.caseTitles.get(r.caseId) ?? null) : (message?.label ?? null);
      return toInformationRequestView(r, title, message, toInformationSuggestion(target ? extractions[target] : null));
    }),
  );
}

const BELL_ITEMS = 6;

export async function notificationSummary(rt: Reader & Pick<Runtime, "informationRequests">): Promise<NotificationSummary> {
  const [openQuestions, rows] = await Promise.all([
    rt.informationRequests.countOpen(rt.tenantId),
    rt.informationRequests.list(rt.tenantId, { status: "open", limit: BELL_ITEMS }),
  ]);
  const items = await Promise.all(
    rows.map(async (r) => {
      let title: string | null = null;
      let source: string | null = null;
      try {
        if (r.caseId) title = (await rt.investigations.getCase(rt.tenantId, r.caseId))?.case.title ?? null;
        if (r.signalId) {
          const s = await rt.repo.getSignal(rt.tenantId, r.signalId);
          title = s?.label ?? title;
          source = s ? signalSource(s).name : null;
        }
      } catch {
        /* the item still links to the queue */
      }
      return {
        id: r.id,
        title: title ?? (r.caseId ? `Investigation ${r.caseId}` : "A held message"),
        createdAt: r.createdAt,
        questions: r.questions.length,
        href: `/review#${r.id}`,
        source,
      };
    }),
  );
  return { openQuestions, items };
}
