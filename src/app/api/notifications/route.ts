import { notificationSummary } from "@/lib/data/information";
import { logEvent } from "@/lib/log";
import { currentMember, getTenantRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

/**
 * Open questions for the signed-in member's organization, re-read by the header bell when the live socket reports a new event. The tenant comes from the
 * session only; the response carries titles, counts and links, never message excerpts.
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
    const summary = await notificationSummary(await getTenantRuntime(member.tenantId));
    return Response.json(summary, { headers: HEADERS });
  } catch (error) {
    logEvent("warn", "notifications.unavailable", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    return Response.json({ error: "unavailable" }, { status: 503, headers: HEADERS });
  }
}
