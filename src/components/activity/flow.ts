import type { SignalRecord } from "@/lib/domain/processing";
import { providerById } from "@/lib/integrations/providers/registry";
import { signalSource, type FeedSource } from "./feed";

/** A connected account shown on the diagram, even before it has sent a signal. */
export interface FlowAccount {
  provider: string;
  name: string;
}

export const FLOW_OUTCOMES = ["investigation", "review", "no_action", "duplicate", "rejected"] as const;
export type FlowOutcome = (typeof FLOW_OUTCOMES)[number];

export interface FlowSourceNode {
  key: string;
  source: FeedSource;
  count: number;
}

/** One recorded signal, used to animate a newly arrived signal along its recorded path. */
export interface FlowStep {
  signalId: string;
  sourceKey: string;
  outcome: FlowOutcome;
  title: string;
  caseId: string | null;
  receivedAt: string;
}

export interface ActivityFlowModel {
  total: number;
  sources: FlowSourceNode[];
  outcomes: Record<FlowOutcome, number>;
  /** Every loaded signal, so the client can tell a newly recorded one from one already on the page. */
  signals: FlowStep[];
}

/** Where a signal ended up, from its recorded processing status and case link only. */
export function flowOutcome(signal: Pick<SignalRecord, "processingStatus" | "caseId">): FlowOutcome {
  if (signal.processingStatus === "rejected") return "rejected";
  if (signal.processingStatus === "duplicate") return "duplicate";
  if (signal.processingStatus === "held_for_review") return "review";
  return signal.caseId ? "investigation" : "no_action";
}

function accountSource(account: FlowAccount): FeedSource {
  const provider = providerById(account.provider);
  if (provider) return { kind: "provider", name: account.name, logo: provider.logo };
  return { kind: "system", name: account.name };
}

/**
 * A signal belongs to a connected account when that provider has exactly one account.
 * With several accounts on the same provider the record does not say which one sent it, so it stays on the provider.
 */
function signalKey(signal: SignalRecord, accounts: readonly FlowAccount[]): { key: string; source: FeedSource } {
  const source = signalSource(signal);
  if (signal.sourceSystem) {
    const matches = accounts.filter((a) => a.provider === signal.sourceSystem);
    if (matches.length === 1) return { key: matches[0]!.name, source: accountSource(matches[0]!) };
  }
  return { key: source.name, source };
}

/**
 * Counts of recorded signals per source and per outcome, plus each signal's recorded path.
 * Every connected account is listed, and every source that has sent a signal. Nothing is folded away.
 */
export function buildActivityFlow(signals: readonly SignalRecord[], accounts: readonly FlowAccount[] = []): ActivityFlowModel {
  const bySource = new Map<string, FlowSourceNode>();
  for (const account of accounts) {
    if (!bySource.has(account.name)) bySource.set(account.name, { key: account.name, source: accountSource(account), count: 0 });
  }
  for (const s of signals) {
    const { key, source } = signalKey(s, accounts);
    const node = bySource.get(key);
    if (node) node.count += 1;
    else bySource.set(key, { key, source, count: 1 });
  }
  const sources = [...bySource.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

  const outcomes = Object.fromEntries(FLOW_OUTCOMES.map((o) => [o, 0])) as Record<FlowOutcome, number>;
  for (const s of signals) outcomes[flowOutcome(s)] += 1;

  const steps = [...signals]
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
    .map((s): FlowStep => {
      return {
        signalId: s.id,
        sourceKey: signalKey(s, accounts).key,
        outcome: flowOutcome(s),
        title: s.label ?? "Untitled message",
        caseId: s.caseId,
        receivedAt: s.receivedAt,
      };
    });

  return { total: signals.length, sources, outcomes, signals: steps };
}
