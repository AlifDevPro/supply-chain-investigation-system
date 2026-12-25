import "server-only";
import type { ChatMessage, ChatModel, ChatToolCall, ChatTurnRequest, ChatTurnResult } from "./chat";
import {
  AiOutputError,
  AiTimeoutError,
  AiUnavailableError,
  MAX_OUTPUT_BYTES,
  type AiProvider,
  type GenerateJsonRequest,
  type GenerateJsonResponse,
} from "./provider";

/** Fixed endpoint: the host is not configurable, so business data cannot be redirected to another server. */
export const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const MAX_ENVELOPE_BYTES = 64 * 1024;
const MAX_TOOL_CALLS_PER_TURN = 6;

const isAbort = (e: unknown) => e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError");
const count = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AiOutputError("response_too_large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function toWire(message: ChatMessage): Record<string, unknown> {
  switch (message.role) {
    case "system":
    case "user":
      return { role: message.role, content: message.content };
    case "assistant":
      return {
        role: "assistant",
        content: message.content,
        ...(message.toolCalls.length
          ? {
              tool_calls: message.toolCalls.map((c) => ({
                id: c.id,
                type: "function",
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  }
}

/** Maps an HTTP status to a short, non-sensitive failure code. The response body is never read or logged. */
function statusCode(status: number): string {
  if (status === 401 || status === 403) return "auth_rejected";
  if (status === 404) return "model_not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "provider_error";
  return `http_${status}`;
}

interface WireToolCall {
  id?: unknown;
  type?: unknown;
  function?: { name?: unknown; arguments?: unknown };
}

interface WireEnvelope {
  choices?: Array<{ message?: { content?: unknown; refusal?: unknown; tool_calls?: unknown } }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

/** One Chat Completions request. Errors map to the provider error classes; response bodies of failures are never read. */
async function postChat(apiKey: string, fetchImpl: typeof fetch, body: Record<string, unknown>, signal: AbortSignal): Promise<WireEnvelope> {
  let response: Response;
  try {
    response = await fetchImpl(OPENAI_CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal,
      redirect: "error",
    });
  } catch (error) {
    if (isAbort(error) || signal.aborted) throw new AiTimeoutError("timeout");
    throw new AiUnavailableError("unreachable");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AiUnavailableError(statusCode(response.status));
  }
  let raw: string;
  try {
    raw = await readCapped(response, MAX_ENVELOPE_BYTES);
  } catch (error) {
    if (isAbort(error) || signal.aborted) throw new AiTimeoutError("timeout");
    throw error;
  }
  try {
    return JSON.parse(raw) as WireEnvelope;
  } catch {
    throw new AiOutputError("envelope_not_json");
  }
}

const UNSUPPORTED_STRICT_KEYWORDS = new Set(["minimum", "maximum", "maxLength", "minLength"]);

/**
 * OpenAI strict structured outputs reject some JSON-schema keywords. They are dropped from the hint sent to the
 * model; the zod schemas on our side still enforce every bound.
 */
export function toStrictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toStrictSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(
    Object.entries(schema as Record<string, unknown>)
      .filter(([k]) => !UNSUPPORTED_STRICT_KEYWORDS.has(k))
      .map(([k, v]) => [k, toStrictSchema(v)]),
  );
}

/** OpenAI adapter for single-shot structured extraction (`AiProvider`). Remote: callers must check the organization opt-in. */
export class OpenAiProvider implements AiProvider {
  readonly kind = "openai" as const;
  readonly remote = true;
  readonly label: string;

  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!apiKey) throw new Error("OPENAI_API_KEY is required");
    this.label = `OpenAI (${model})`;
  }

  async generateJson(request: GenerateJsonRequest): Promise<GenerateJsonResponse> {
    const envelope = await postChat(
      this.apiKey,
      this.fetchImpl,
      {
        model: this.model,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.user },
        ],
        max_completion_tokens: request.maxOutputTokens,
        response_format: {
          type: "json_schema",
          json_schema: { name: request.task.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64), strict: true, schema: toStrictSchema(request.jsonSchema) },
        },
      },
      request.signal,
    );
    const usage = { inputTokens: count(envelope.usage?.prompt_tokens), outputTokens: count(envelope.usage?.completion_tokens) };
    const message = envelope.choices?.[0]?.message;
    if (!message) throw new AiOutputError("missing_message");
    if (typeof message.refusal === "string" && message.refusal) throw new AiOutputError("refused");
    if (typeof message.content !== "string" || !message.content) throw new AiOutputError("missing_content");
    if (Buffer.byteLength(message.content, "utf8") > MAX_OUTPUT_BYTES) throw new AiOutputError("response_too_large");
    return { text: message.content, usage };
  }
}

/** OpenAI Chat Completions adapter (non-streaming, function tools, strict JSON-schema final output). */
export class OpenAiChatModel implements ChatModel {
  readonly provider = "openai" as const;
  readonly remote = true;
  readonly label: string;

  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!apiKey) throw new Error("OPENAI_API_KEY is required");
    this.label = `OpenAI (${model})`;
  }

  async turn(request: ChatTurnRequest): Promise<ChatTurnResult> {
    const body: Record<string, unknown> = {
      model: this.model,
      messages: request.messages.map(toWire),
      max_completion_tokens: request.maxOutputTokens,
      response_format: {
        type: "json_schema",
        json_schema: { name: request.responseSchema.name, strict: true, schema: request.responseSchema.schema },
      },
    };
    if (request.tools.length) {
      body.tools = request.tools.map((t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters, strict: true },
      }));
      body.tool_choice = request.allowTools ? "auto" : "none";
    }

    const envelope = await postChat(this.apiKey, this.fetchImpl, body, request.signal);
    const usage = { inputTokens: count(envelope.usage?.prompt_tokens), outputTokens: count(envelope.usage?.completion_tokens) };
    const message = envelope.choices?.[0]?.message;
    if (!message) throw new AiOutputError("missing_message");
    if (typeof message.refusal === "string" && message.refusal) throw new AiOutputError("refused");

    if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
      if (message.tool_calls.length > MAX_TOOL_CALLS_PER_TURN) throw new AiOutputError("too_many_tool_calls");
      const calls: ChatToolCall[] = (message.tool_calls as WireToolCall[]).map((c) => {
        if (typeof c.id !== "string" || typeof c.function?.name !== "string" || typeof c.function.arguments !== "string") {
          throw new AiOutputError("malformed_tool_call");
        }
        return { id: c.id.slice(0, 80), name: c.function.name.slice(0, 64), arguments: c.function.arguments.slice(0, 2000) };
      });
      return { kind: "tool_calls", calls, content: typeof message.content === "string" ? message.content : null, usage };
    }
    if (typeof message.content !== "string" || !message.content) throw new AiOutputError("missing_content");
    return { kind: "final", text: message.content, usage };
  }
}
