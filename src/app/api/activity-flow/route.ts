import { buildActivityFlow, type ActivityFlowModel, type FlowAccount } from "@/components/activity/flow";
import { logEvent } from "@/lib/log";
import { currentMember, getTenantRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const SIGNAL_LIMIT = 200;

export type ActivityFlowSnapshot = { asOf: string; flow: ActivityFlowModel };

/**
 * Recorded signal flow for the signed-in member's organization. Live Activity re-reads this when the socket reports a new event.
 * The tenant comes from the session only. Labels already shown on the page; no message body.
 */
export async function GET() {
  let member;
  try {
    member = await currentMember();
  } catch {
    return Response.json({ error: "unavailable" }, { status: 503, headers: HEADERS });
  }
  if (!member) return Response.json({ error: "signed_out" }, { status: 401, headers: HEADERS });
  try {
    const rt = await getTenantRuntime(member.tenantId);
    const [signals, connections] = await Promise.all([
      rt.repo.listSignals(member.tenantId, { limit: SIGNAL_LIMIT }),
      rt.connections.list(member.tenantId, { limit: 50 }),
    ]);
    const accounts: FlowAccount[] = connections.filter((c) => c.status !== "revoked").map((c) => ({ provider: c.provider, name: c.accountLabel }));
    const body: ActivityFlowSnapshot = { asOf: new Date().toISOString(), flow: buildActivityFlow(signals, accounts) };
    return Response.json(body, { headers: HEADERS });
  } catch (error) {
    logEvent("warn", "activity_flow.unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return Response.json({ error: "unavailable" }, { status: 503, headers: HEADERS });
  }
}
