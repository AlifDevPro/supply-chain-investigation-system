import { revalidatePath } from "next/cache";
import { askAssistant } from "@/lib/assistant/service";
import { encodeAskEvent, type AskStreamEvent } from "@/lib/assistant/stream-protocol";
import { MAX_QUESTION_CHARS } from "@/lib/assistant/types";
import { logEvent } from "@/lib/log";
import { assistantServiceDeps, currentMember, forTenant, getAssistantLimiter, getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;

function json(status: number, error: string) {
  return Response.json({ error }, { status });
}

/** Browsers send Origin on POST; a request from another site is refused even though the cookie is SameSite=Lax. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json(403, "forbidden");
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json(413, "too_large");
  let question = "";
  try {
    const body = JSON.parse(raw) as { question?: unknown };
    question = typeof body.question === "string" ? body.question.slice(0, MAX_QUESTION_CHARS + 1) : "";
  } catch {
    return json(400, "invalid_body");
  }

  const member = await currentMember();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AskStreamEvent) => controller.enqueue(encoder.encode(encodeAskEvent(event)));
      try {
        if (!member) return send({ type: "failed", failure: "signed_out" });
        if (!getAssistantLimiter().check(`assistant-${member.userId}`).allowed) return send({ type: "failed", failure: "rate_limited" });
        const runtime = forTenant(await getRuntime(), member.tenantId);
        const result = await askAssistant(assistantServiceDeps(runtime), member, question, {
          onToolStart: (tool) => send({ type: "step", tool }),
        });
        if (!result.ok) return send({ type: "failed", failure: result.failure });
        logEvent("info", "assistant.asked", {
          queryId: result.view.id,
          tenantId: member.tenantId,
          userId: member.userId,
          status: result.view.status,
          durationMs: result.view.durationMs,
        });
        revalidatePath("/assistant");
        send({ type: "done", view: result.view });
      } catch (error) {
        logEvent("error", "assistant.ask_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
        send({ type: "failed", failure: "store_error" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
