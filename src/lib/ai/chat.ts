/**
 * Chat-with-tools boundary used by the assistant. Like `AiProvider`, it hides provider specifics; unlike it, a turn
 * may ask the server to run tools. Everything a model returns is untrusted: tool arguments are validated by the
 * tool registry and the final text by the assistant output schema.
 */
export type ChatProviderKind = "openai" | "ollama";

export interface ChatToolSpec {
  name: string;
  description: string;
  /** Strict JSON schema: every property required, no additional properties. */
  parameters: Record<string, unknown>;
}

export interface ChatToolCall {
  id: string;
  name: string;
  /** Raw JSON text produced by the model. Not parsed or trusted here. */
  arguments: string;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls: ChatToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface ChatTurnRequest {
  messages: ChatMessage[];
  tools: ChatToolSpec[];
  /** When false the model must answer now (tool budget spent). */
  allowTools: boolean;
  responseSchema: { name: string; schema: Record<string, unknown> };
  maxOutputTokens: number;
  signal: AbortSignal;
}

export interface ChatUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export type ChatTurnResult =
  | { kind: "tool_calls"; calls: ChatToolCall[]; content: string | null; usage: ChatUsage }
  | { kind: "final"; text: string; usage: ChatUsage };

export interface ChatModel {
  readonly provider: ChatProviderKind;
  readonly model: string;
  readonly label: string;
  /** True when requests leave this machine. */
  readonly remote: boolean;
  turn(request: ChatTurnRequest): Promise<ChatTurnResult>;
}
