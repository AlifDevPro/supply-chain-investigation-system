import { describe, expect, it, vi } from "vitest";
import { EXTRACTION_JSON_SCHEMA, EXTRACTION_PROMPT_VERSION } from "./extraction-schema";
import { OPENAI_CHAT_URL, OpenAiChatModel, OpenAiProvider, toStrictSchema } from "./openai";
import { AiOutputError, AiTimeoutError, AiUnavailableError, type GenerateJsonRequest } from "./provider";
import type { ChatTurnRequest } from "./chat";

const KEY = "sk-test-0123456789abcdefghij";

function request(overrides: Partial<ChatTurnRequest> = {}): ChatTurnRequest {
  return {
    messages: [
      { role: "system", content: "sys" },
      { role: "user", content: "q" },
    ],
    tools: [{ name: "overview_metrics", description: "d", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } }],
    allowTools: true,
    responseSchema: { name: "answer", schema: { type: "object" } },
    maxOutputTokens: 100,
    signal: new AbortController().signal,
    ...overrides,
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("OpenAiChatModel", () => {
  it("posts to the fixed OpenAI endpoint with strict tools and a JSON-schema answer format", async () => {
    const fetchImpl = vi.fn(async () =>
      json({ choices: [{ message: { content: '{"answer":"ok"}' } }], usage: { prompt_tokens: 10, completion_tokens: 3 } }),
    );
    const model = new OpenAiChatModel(KEY, "test-model", fetchImpl as unknown as typeof fetch);
    const result = await model.turn(request());
    expect(result).toEqual({ kind: "final", text: '{"answer":"ok"}', usage: { inputTokens: 10, outputTokens: 3 } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(OPENAI_CHAT_URL);
    expect(init.redirect).toBe("error");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("test-model");
    expect(body.tool_choice).toBe("auto");
    expect(body.tools[0].function.strict).toBe(true);
    expect(body.response_format.json_schema.strict).toBe(true);
  });

  it("asks for a final answer with tool_choice none when tools are not allowed", async () => {
    const fetchImpl = vi.fn(async () => json({ choices: [{ message: { content: "{}" } }] }));
    await new OpenAiChatModel(KEY, "m", fetchImpl as unknown as typeof fetch).turn(request({ allowTools: false }));
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.tool_choice).toBe("none");
  });

  it("returns tool calls without trusting their arguments", async () => {
    const fetchImpl = vi.fn(async () =>
      json({
        choices: [{ message: { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "get_shipment", arguments: '{"shipmentId":"S-1"}' } }] } }],
      }),
    );
    const result = await new OpenAiChatModel(KEY, "m", fetchImpl as unknown as typeof fetch).turn(request());
    expect(result).toMatchObject({ kind: "tool_calls", calls: [{ id: "c1", name: "get_shipment", arguments: '{"shipmentId":"S-1"}' }] });
  });

  it("maps HTTP failures to short codes that never include the key or the response body", async () => {
    const fetchImpl = vi.fn(async () => json({ error: { message: `bad key ${KEY}` } }, 401));
    const error = await new OpenAiChatModel(KEY, "m", fetchImpl as unknown as typeof fetch).turn(request()).catch((e) => e);
    expect(error).toBeInstanceOf(AiUnavailableError);
    expect(error.message).toBe("auth_rejected");
    expect(String(error.message)).not.toContain(KEY);
  });

  it("rejects refusals, malformed envelopes and oversized responses", async () => {
    const refusal = vi.fn(async () => json({ choices: [{ message: { content: null, refusal: "no" } }] }));
    await expect(new OpenAiChatModel(KEY, "m", refusal as unknown as typeof fetch).turn(request())).rejects.toBeInstanceOf(AiOutputError);
    const notJson = vi.fn(async () => new Response("<html>", { status: 200 }));
    await expect(new OpenAiChatModel(KEY, "m", notJson as unknown as typeof fetch).turn(request())).rejects.toBeInstanceOf(AiOutputError);
    const huge = vi.fn(async () => new Response("x".repeat(70 * 1024), { status: 200 }));
    await expect(new OpenAiChatModel(KEY, "m", huge as unknown as typeof fetch).turn(request())).rejects.toBeInstanceOf(AiOutputError);
  });

  it("reports an aborted request as a timeout", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn(async () => {
      throw new DOMException("aborted", "AbortError");
    });
    await expect(
      new OpenAiChatModel(KEY, "m", fetchImpl as unknown as typeof fetch).turn(request({ signal: controller.signal })),
    ).rejects.toBeInstanceOf(AiTimeoutError);
  });
});

describe("OpenAiProvider (extraction)", () => {
  const extraction = (): GenerateJsonRequest => ({
    task: EXTRACTION_PROMPT_VERSION,
    system: "sys",
    user: "msg",
    jsonSchema: EXTRACTION_JSON_SCHEMA,
    maxOutputTokens: 400,
    signal: new AbortController().signal,
  });

  it("is remote and sends a strict schema without the keywords strict mode rejects", async () => {
    const fetchImpl = vi.fn(async () => json({ choices: [{ message: { content: '{"delayDays":null}' } }], usage: { prompt_tokens: 7, completion_tokens: 2 } }));
    const provider = new OpenAiProvider(KEY, "gpt-test", fetchImpl as unknown as typeof fetch);
    expect(provider).toMatchObject({ kind: "openai", remote: true, label: "OpenAI (gpt-test)" });
    const res = await provider.generateJson(extraction());
    expect(res).toEqual({ text: '{"delayDays":null}', usage: { inputTokens: 7, outputTokens: 2 } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(OPENAI_CHAT_URL);
    const body = JSON.parse(String(init.body));
    expect(body.response_format.json_schema).toMatchObject({ name: "signal-extraction_v1", strict: true });
    expect(JSON.stringify(body.response_format.json_schema.schema)).not.toMatch(/"(minimum|maximum|maxLength)"/);
    expect(body.tools).toBeUndefined();
  });

  it("maps refusals and HTTP failures to provider errors", async () => {
    const refusal = vi.fn(async () => json({ choices: [{ message: { content: null, refusal: "no" } }] }));
    await expect(new OpenAiProvider(KEY, "m", refusal as unknown as typeof fetch).generateJson(extraction())).rejects.toBeInstanceOf(AiOutputError);
    const limited = vi.fn(async () => json({}, 429));
    const error = await new OpenAiProvider(KEY, "m", limited as unknown as typeof fetch).generateJson(extraction()).catch((e) => e);
    expect(error).toBeInstanceOf(AiUnavailableError);
    expect(error.message).toBe("rate_limited");
  });

  it("strips only unsupported keywords, recursively", () => {
    expect(toStrictSchema({ type: "object", properties: { a: { type: "integer", minimum: 1, maximum: 3, enum: [1, 2] } } })).toEqual({
      type: "object",
      properties: { a: { type: "integer", enum: [1, 2] } },
    });
  });
});
