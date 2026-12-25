import { describe, expect, it, vi } from "vitest";
import type { ChatTurnRequest } from "./chat";
import { OllamaChatModel } from "./ollama-chat";
import { AiOutputError, AiUnavailableError } from "./provider";

const BASE = "http://127.0.0.1:11434";
const SCHEMA = { type: "object", properties: { answer: { type: "string" } }, required: ["answer"] };

function request(overrides: Partial<ChatTurnRequest> = {}): ChatTurnRequest {
  return {
    messages: [
      { role: "system", content: "sys" },
      { role: "user", content: "q" },
    ],
    tools: [{ name: "overview_metrics", description: "d", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }],
    allowTools: true,
    responseSchema: { name: "answer", schema: SCHEMA },
    maxOutputTokens: 100,
    signal: new AbortController().signal,
    ...overrides,
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>, i = 0) => JSON.parse(String((fetchImpl.mock.calls[i] as unknown as [URL, RequestInit])[1].body));

describe("OllamaChatModel", () => {
  it("refuses a non-loopback server", () => {
    expect(() => new OllamaChatModel("https://ollama.example.com", "m")).toThrow(/loopback/);
  });

  it("is local and returns tool calls with generated ids and string arguments", async () => {
    const fetchImpl = vi.fn(async () =>
      json({ message: { content: "", tool_calls: [{ function: { name: "get_shipment", arguments: { shipmentId: "S-1" } } }] }, prompt_eval_count: 5, eval_count: 2 }),
    );
    const model = new OllamaChatModel(BASE, "qwen2.5:7b", fetchImpl as unknown as typeof fetch);
    expect(model).toMatchObject({ provider: "ollama", remote: false, label: "local Ollama (qwen2.5:7b)" });
    const result = await model.turn(request());
    expect(result).toMatchObject({ kind: "tool_calls", calls: [{ name: "get_shipment", arguments: '{"shipmentId":"S-1"}' }], usage: { inputTokens: 5, outputTokens: 2 } });
    if (result.kind === "tool_calls") expect(result.calls[0]!.id).toMatch(/^call_/);
    const body = bodyOf(fetchImpl);
    expect(body.tools[0].function.name).toBe("overview_metrics");
    expect(body.format).toBeUndefined();
    expect(String((fetchImpl.mock.calls[0] as unknown as [URL])[0])).toBe(`${BASE}/api/chat`);
  });

  it("sends tool results by tool name, since Ollama has no call ids", async () => {
    const fetchImpl = vi.fn(async () => json({ message: { content: '{"answer":"3"}' } }));
    await new OllamaChatModel(BASE, "m", fetchImpl as unknown as typeof fetch).turn(
      request({
        messages: [
          { role: "user", content: "q" },
          { role: "assistant", content: null, toolCalls: [{ id: "call_1", name: "overview_metrics", arguments: "{}" }] },
          { role: "tool", toolCallId: "call_1", content: '{"rows":[]}' },
        ],
      }),
    );
    const messages = bodyOf(fetchImpl).messages;
    expect(messages[1].tool_calls[0].function).toEqual({ name: "overview_metrics", arguments: {} });
    expect(messages[2]).toEqual({ role: "tool", tool_name: "overview_metrics", content: '{"rows":[]}' });
  });

  it("enforces the answer schema when tools are not allowed", async () => {
    const fetchImpl = vi.fn(async () => json({ message: { content: '{"answer":"ok"}' } }));
    const result = await new OllamaChatModel(BASE, "m", fetchImpl as unknown as typeof fetch).turn(request({ allowTools: false }));
    expect(result).toMatchObject({ kind: "final", text: '{"answer":"ok"}' });
    expect(bodyOf(fetchImpl).format).toEqual(SCHEMA);
    expect(bodyOf(fetchImpl).tools).toBeUndefined();
  });

  it("asks once more with the schema when the model answers in prose while tools are offered", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json({ message: { content: "There are three cases." }, prompt_eval_count: 4, eval_count: 4 }))
      .mockResolvedValueOnce(json({ message: { content: '{"answer":"3"}' }, prompt_eval_count: 6, eval_count: 3 }));
    const result = await new OllamaChatModel(BASE, "m", fetchImpl as unknown as typeof fetch).turn(request());
    expect(result).toEqual({ kind: "final", text: '{"answer":"3"}', usage: { inputTokens: 10, outputTokens: 7 } });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchImpl, 1).format).toEqual(SCHEMA);
    expect(bodyOf(fetchImpl, 1).tools).toBeUndefined();
  });

  it("maps failures to provider errors", async () => {
    const missing = vi.fn(async () => json({ error: "model not found" }, 404));
    const error = await new OllamaChatModel(BASE, "m", missing as unknown as typeof fetch).turn(request()).catch((e) => e);
    expect(error).toBeInstanceOf(AiUnavailableError);
    expect(error.message).toBe("model_not_found");
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(new OllamaChatModel(BASE, "m", down as unknown as typeof fetch).turn(request())).rejects.toBeInstanceOf(AiUnavailableError);
    const tooMany = vi.fn(async () => json({ message: { tool_calls: Array.from({ length: 7 }, () => ({ function: { name: "x", arguments: {} } })) } }));
    await expect(new OllamaChatModel(BASE, "m", tooMany as unknown as typeof fetch).turn(request())).rejects.toBeInstanceOf(AiOutputError);
  });
});
