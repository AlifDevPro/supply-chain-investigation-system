import { randomUUID } from "node:crypto";
import type { ChatMessage, ChatModel, ChatToolCall, ChatTurnRequest, ChatTurnResult } from "./chat";
import { isLoopbackUrl } from "./ollama";
import { AiOutputError, AiTimeoutError, AiUnavailableError } from "./provider";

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

interface OllamaEnvelope {
  message?: { content?: unknown; tool_calls?: unknown };
  prompt_eval_count?: unknown;
  eval_count?: unknown;
}

interface OllamaWireToolCall {
  function?: { name?: unknown; arguments?: unknown };
}

function parseArguments(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/** Ollama has no tool-call ids: tool results are matched to calls by function name. */
function toWire(messages: ChatMessage[]): Record<string, unknown>[] {
  const nameById = new Map<string, string>();
  return messages.map((message) => {
    switch (message.role) {
      case "system":
      case "user":
        return { role: message.role, content: message.content };
      case "assistant":
        for (const c of message.toolCalls) nameById.set(c.id, c.name);
        return {
          role: "assistant",
          content: message.content ?? "",
          ...(message.toolCalls.length
            ? { tool_calls: message.toolCalls.map((c) => ({ function: { name: c.name, arguments: parseArguments(c.arguments) } })) }
            : {}),
        };
      case "tool":
        return { role: "tool", tool_name: nameById.get(message.toolCallId) ?? "", content: message.content };
    }
  });
}

function isJsonObject(text: string): boolean {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && !Array.isArray(v);
  } catch {
    return false;
  }
}

/**
 * Local Ollama chat-with-tools adapter (`POST /api/chat`, non-streaming). Loopback only, so questions and tool rows
 * stay on this machine. Small local models call tools less reliably than hosted ones; output is validated the same way.
 */
export class OllamaChatModel implements ChatModel {
  readonly provider = "ollama" as const;
  readonly remote = false;
  readonly label: string;

  constructor(
    private readonly baseUrl: string,
    readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!isLoopbackUrl(baseUrl)) throw new Error("OLLAMA_BASE_URL must be a loopback address");
    this.label = `local Ollama (${model})`;
  }

  private async post(body: Record<string, unknown>, signal: AbortSignal): Promise<OllamaEnvelope> {
    let response: Response;
    try {
      response = await this.fetchImpl(new URL("/api/chat", this.baseUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      throw new AiUnavailableError(response.status === 404 ? "model_not_found" : `http_${response.status}`);
    }
    let raw: string;
    try {
      raw = await readCapped(response, MAX_ENVELOPE_BYTES);
    } catch (error) {
      if (isAbort(error) || signal.aborted) throw new AiTimeoutError("timeout");
      throw error;
    }
    try {
      return JSON.parse(raw) as OllamaEnvelope;
    } catch {
      throw new AiOutputError("envelope_not_json");
    }
  }

  async turn(request: ChatTurnRequest): Promise<ChatTurnResult> {
    const base = {
      model: this.model,
      stream: false,
      options: { temperature: 0, num_predict: request.maxOutputTokens },
      messages: toWire(request.messages),
    };
    const withTools = request.allowTools && request.tools.length > 0;
    const envelope = await this.post(
      withTools
        ? { ...base, tools: request.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })) }
        : { ...base, format: request.responseSchema.schema },
      request.signal,
    );
    let usage = { inputTokens: count(envelope.prompt_eval_count), outputTokens: count(envelope.eval_count) };
    const message = envelope.message;
    if (!message) throw new AiOutputError("missing_message");

    if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
      if (message.tool_calls.length > MAX_TOOL_CALLS_PER_TURN) throw new AiOutputError("too_many_tool_calls");
      const calls: ChatToolCall[] = (message.tool_calls as OllamaWireToolCall[]).map((c) => {
        const name = c.function?.name;
        if (typeof name !== "string") throw new AiOutputError("malformed_tool_call");
        const args = c.function?.arguments;
        const text = typeof args === "string" ? args : JSON.stringify(args ?? {});
        return { id: `call_${randomUUID().slice(0, 8)}`, name: name.slice(0, 64), arguments: text.slice(0, 2000) };
      });
      return { kind: "tool_calls", calls, content: typeof message.content === "string" && message.content ? message.content : null, usage };
    }

    const content = typeof message.content === "string" ? message.content : "";
    if (content && (!withTools || isJsonObject(content))) return { kind: "final", text: content, usage };
    if (!withTools) throw new AiOutputError("missing_content");

    // The model answered in prose while tools were offered; ask once more with the answer schema enforced.
    const formatted = await this.post({ ...base, format: request.responseSchema.schema }, request.signal);
    usage = {
      inputTokens: (usage.inputTokens ?? 0) + (count(formatted.prompt_eval_count) ?? 0),
      outputTokens: (usage.outputTokens ?? 0) + (count(formatted.eval_count) ?? 0),
    };
    const text = formatted.message?.content;
    if (typeof text !== "string" || !text) throw new AiOutputError("missing_content");
    return { kind: "final", text, usage };
  }
}
