import type { ChatModel } from "./chat";
import { MockProvider } from "./mock";
import { OllamaProvider } from "./ollama";
import { OllamaChatModel } from "./ollama-chat";
import { OpenAiChatModel, OpenAiProvider } from "./openai";
import type { AiProvider } from "./provider";

export type AiProviderSetting = "none" | "mock" | "ollama" | "openai";

export interface AiConfig {
  /** null when AI_PROVIDER=none: an explicit "AI off" state, never a silent substitute. */
  provider: AiProvider | null;
  timeoutMs: number;
  maxRetries: number;
}

export interface AiEnv {
  AI_PROVIDER: AiProviderSetting;
  OLLAMA_BASE_URL: string;
  OLLAMA_MODEL?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  AI_TIMEOUT_MS: number;
  AI_MAX_RETRIES: number;
}

function openAiCredentials(env: AiEnv): { key: string; model: string } {
  if (!env.OPENAI_API_KEY || !env.OPENAI_MODEL) throw new Error("OPENAI_API_KEY and OPENAI_MODEL are required when AI_PROVIDER=openai");
  return { key: env.OPENAI_API_KEY, model: env.OPENAI_MODEL };
}

/** Builds exactly the configured provider. There is no fallback from one provider to another. */
export function createAiConfig(env: AiEnv, fetchImpl: typeof fetch = fetch): AiConfig {
  const base = { timeoutMs: env.AI_TIMEOUT_MS, maxRetries: env.AI_MAX_RETRIES };
  switch (env.AI_PROVIDER) {
    case "none":
      return { ...base, provider: null };
    case "mock":
      return { ...base, provider: new MockProvider() };
    case "ollama":
      if (!env.OLLAMA_MODEL) throw new Error("OLLAMA_MODEL is required when AI_PROVIDER=ollama");
      return { ...base, provider: new OllamaProvider(env.OLLAMA_BASE_URL, env.OLLAMA_MODEL, fetchImpl) };
    case "openai": {
      const { key, model } = openAiCredentials(env);
      return { ...base, provider: new OpenAiProvider(key, model, fetchImpl) };
    }
  }
}

/**
 * The Ask AI chat model for the same `AI_PROVIDER` switch. `none` and `mock` have no chat model (the mock is not a
 * model), so Ask AI reports "not configured". Never falls back between local and remote.
 */
export function createChatModel(env: AiEnv, fetchImpl: typeof fetch = fetch): ChatModel | null {
  switch (env.AI_PROVIDER) {
    case "none":
    case "mock":
      return null;
    case "ollama":
      if (!env.OLLAMA_MODEL) throw new Error("OLLAMA_MODEL is required when AI_PROVIDER=ollama");
      return new OllamaChatModel(env.OLLAMA_BASE_URL, env.OLLAMA_MODEL, fetchImpl);
    case "openai": {
      const { key, model } = openAiCredentials(env);
      return new OpenAiChatModel(key, model, fetchImpl);
    }
  }
}
