import { describe, expect, it } from "vitest";
import { EnvError, parseEnv } from "./env";

const DB = { DATABASE_URL: "postgres://localhost:5432/sci" };

describe("parseEnv", () => {
  it("defaults to the database store and requires DATABASE_URL", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
    expect(parseEnv(DB)).toMatchObject({ DATA_SOURCE: "database", ENABLE_OPERATOR_ACTIONS: false });
    expect(parseEnv({ DATA_SOURCE: "memory" }).DATA_SOURCE).toBe("memory");
  });

  it("rejects the removed fixtures mode with a clear message", () => {
    expect(() => parseEnv({ DATA_SOURCE: "fixtures" })).toThrow(/removed/);
  });

  it("treats blank values as unset", () => {
    expect(parseEnv({ ...DB, DATA_SOURCE: "", ZOHO_CLIENT_ID: "  ", INTEGRATIONS_ENCRYPTION_KEY: "" })).toMatchObject({
      DATA_SOURCE: "database",
      ZOHO_CLIENT_ID: undefined,
      INTEGRATIONS_ENCRYPTION_KEY: undefined,
    });
  });

  it("validates the optional pool size", () => {
    expect(parseEnv(DB).DATABASE_POOL_MAX).toBe(5);
    expect(parseEnv({ ...DB, DATABASE_POOL_MAX: "1" }).DATABASE_POOL_MAX).toBe(1);
    expect(() => parseEnv({ ...DB, DATABASE_POOL_MAX: "0" })).toThrow(EnvError);
    expect(() => parseEnv({ ...DB, DATABASE_POOL_MAX: "abc" })).toThrow(EnvError);
  });

  it("defaults AI to off and validates the AI settings", () => {
    expect(parseEnv(DB)).toMatchObject({ AI_PROVIDER: "none", AI_TIMEOUT_MS: 15000, AI_MAX_RETRIES: 1 });
    expect(parseEnv({ ...DB, AI_PROVIDER: "mock" }).AI_PROVIDER).toBe("mock");
    expect(() => parseEnv({ ...DB, AI_PROVIDER: "openai" })).toThrow(EnvError);
    expect(() => parseEnv({ ...DB, AI_MAX_RETRIES: "3" })).toThrow(EnvError);
    expect(() => parseEnv({ ...DB, AI_TIMEOUT_MS: "100" })).toThrow(EnvError);
  });

  it("requires a model and a loopback URL for Ollama", () => {
    expect(() => parseEnv({ ...DB, AI_PROVIDER: "ollama" })).toThrow(/OLLAMA_MODEL/);
    expect(parseEnv({ ...DB, AI_PROVIDER: "ollama", OLLAMA_MODEL: "qwen2.5:3b" }).OLLAMA_BASE_URL).toBe("http://127.0.0.1:11434");
    expect(() =>
      parseEnv({ ...DB, AI_PROVIDER: "ollama", OLLAMA_MODEL: "m", OLLAMA_BASE_URL: "https://ollama.example.com" }),
    ).toThrow(/loopback/);
  });

  it("requires the OpenAI key and model for AI_PROVIDER=openai, without echoing the key", () => {
    expect(() => parseEnv({ ...DB, AI_PROVIDER: "openai" })).toThrow(/OPENAI_API_KEY/);
    const key = "sk-test-0123456789abcdefghij";
    expect(parseEnv({ ...DB, AI_PROVIDER: "openai", OPENAI_API_KEY: key, OPENAI_MODEL: "gpt-test" }).AI_PROVIDER).toBe("openai");
    expect(() => parseEnv({ ...DB, AI_PROVIDER: "openai", OPENAI_MODEL: "gpt-test" })).toThrow(/^(?!.*sk-test)/s);
    expect(() => parseEnv({ ...DB, AI_PROVIDER: "remote" })).toThrow(EnvError);
  });

  it("requires OAuth client IDs and secrets in pairs", () => {
    expect(() => parseEnv({ ...DB, GOOGLE_CLIENT_ID: "client-id-value" })).toThrow(/GOOGLE_CLIENT_ID/);
    expect(parseEnv({ ...DB, GOOGLE_CLIENT_ID: "client-id-value", GOOGLE_CLIENT_SECRET: "client-secret-value" }).GOOGLE_CLIENT_ID).toBe("client-id-value");
    expect(() => parseEnv({ ...DB, ZOHO_CLIENT_SECRET: "client-secret-value" })).toThrow(/ZOHO_CLIENT_ID/);
  });

  it("rejects a malformed encryption key and never echoes the value", () => {
    try {
      parseEnv({ ...DB, INTEGRATIONS_ENCRYPTION_KEY: "short-secret-value" });
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect((error as Error).message).toContain("INTEGRATIONS_ENCRYPTION_KEY");
      expect((error as Error).message).not.toContain("short-secret-value");
    }
    expect(parseEnv({ ...DB, INTEGRATIONS_ENCRYPTION_KEY: "ab".repeat(32) }).INTEGRATIONS_ENCRYPTION_KEY).toHaveLength(64);
  });

  it("rejects unknown data sources", () => {
    expect(() => parseEnv({ DATA_SOURCE: "sqlite" })).toThrow(EnvError);
  });
});
