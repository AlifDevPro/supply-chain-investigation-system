import "server-only";
import { z } from "zod";
import { isLoopbackUrl } from "@/lib/ai/ollama";

/**
 * Server-only configuration (AGENTS.md 19). Validated once; a misconfiguration fails clearly instead of
 * silently changing behavior. Nothing here is exposed to the browser: no variable has a NEXT_PUBLIC_ prefix.
 */
const flag = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => v === "true");

const envSchema = z
  .object({
    /** `database` (default) is the production store. `memory` is a development mode that starts empty and resets on restart. */
    DATA_SOURCE: z.enum(["memory", "database"]).default("database"),
    DATABASE_URL: z.string().min(1).optional(),
    /** Shows "Open investigation" / "Re-run investigation". Still requires a signed-in session. */
    ENABLE_OPERATOR_ACTIONS: flag,
    /** HMAC key for the signed session cookie. Required to sign in. Never expose to the browser. */
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters").optional(),
    /** Optional Google OAuth client. Both must be set together. Never expose the secret to the browser. */
    GOOGLE_CLIENT_ID: z.string().min(10).max(200).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(10).max(200).optional(),
    /** Optional pool size (1-20). Lower it if the database pooler limits client connections. */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
    /**
     * One switch for every AI feature (extraction, Ask AI, information-request wording). `none` is an explicit
     * "AI off" state. `openai` is remote and still needs each organization's opt-in; `ollama` stays on this machine.
     */
    AI_PROVIDER: z.enum(["none", "mock", "ollama", "openai"]).default("none"),
    OLLAMA_BASE_URL: z.string().default("http://127.0.0.1:11434"),
    OLLAMA_MODEL: z.string().trim().min(1).max(100).optional(),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(15_000),
    AI_MAX_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    MCP_TOOL_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5_000),
    /**
     * 32-byte key (64 hex characters) that encrypts connector OAuth tokens at rest (AES-256-GCM).
     * Required to connect Gmail or Zoho. Generate with: openssl rand -hex 32
     */
    INTEGRATIONS_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, "INTEGRATIONS_ENCRYPTION_KEY must be 64 hexadecimal characters (32 bytes)")
      .optional(),
    /** Optional Zoho API Console client (server-based application). Both must be set together. */
    ZOHO_CLIENT_ID: z.string().min(10).max(200).optional(),
    ZOHO_CLIENT_SECRET: z.string().min(10).max(200).optional(),
    /**
     * How often the server checks connected sources for new mail and records, in seconds. 0 turns automatic
     * checking off (sources then only sync with `npm run integrations:poll`).
     */
    CONNECTOR_SYNC_INTERVAL_SECONDS: z.coerce
      .number()
      .int()
      .refine((n) => n >= 0 && n <= 3600, "CONNECTOR_SYNC_INTERVAL_SECONDS must be between 0 and 3600")
      .default(1),
    /**
     * OpenAI key and model, used only when AI_PROVIDER=openai (remote). Organizations must still opt in before any of
     * their data is sent. Never expose to the browser.
     */
    OPENAI_API_KEY: z.string().min(20).max(400).regex(/^\S+$/, "OPENAI_API_KEY must not contain spaces").optional(),
    OPENAI_MODEL: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9._:-]+$/, "OPENAI_MODEL has unsupported characters").optional(),
    OPENAI_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(60_000).default(30_000),
  })
  .superRefine((env, ctx) => {
    if (env.DATA_SOURCE === "database" && !env.DATABASE_URL) {
      ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "DATABASE_URL is required when DATA_SOURCE=database" });
    }
    if (Boolean(env.ZOHO_CLIENT_ID) !== Boolean(env.ZOHO_CLIENT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["ZOHO_CLIENT_ID"],
        message: "ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET must both be set, or both left blank",
      });
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set, or both left blank",
      });
    }
    if (Boolean(env.OPENAI_API_KEY) !== Boolean(env.OPENAI_MODEL)) {
      ctx.addIssue({
        code: "custom",
        path: ["OPENAI_API_KEY"],
        message: "OPENAI_API_KEY and OPENAI_MODEL must both be set, or both left blank",
      });
    }
    if (env.AI_PROVIDER === "openai" && (!env.OPENAI_API_KEY || !env.OPENAI_MODEL)) {
      ctx.addIssue({ code: "custom", path: ["OPENAI_API_KEY"], message: "OPENAI_API_KEY and OPENAI_MODEL are required when AI_PROVIDER=openai" });
    }
    if (env.AI_PROVIDER === "ollama") {
      if (!env.OLLAMA_MODEL) {
        ctx.addIssue({ code: "custom", path: ["OLLAMA_MODEL"], message: "OLLAMA_MODEL is required when AI_PROVIDER=ollama" });
      }
      if (!isLoopbackUrl(env.OLLAMA_BASE_URL)) {
        ctx.addIssue({
          code: "custom",
          path: ["OLLAMA_BASE_URL"],
          message: "OLLAMA_BASE_URL must be a loopback address (localhost, 127.0.0.1 or [::1]); remote inference is not allowed",
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export class EnvError extends Error {}

/** Parses an env object. Messages name the variable but never echo its value. */
export function parseEnv(source: Record<string, string | undefined>): AppEnv {
  const blank = (v: string | undefined) => (v === undefined || v.trim() === "" ? undefined : v);
  if (blank(source.DATA_SOURCE) === "fixtures") {
    throw new EnvError("DATA_SOURCE=fixtures was removed. Use DATA_SOURCE=database (or memory for local development).");
  }
  const result = envSchema.safeParse({
    DATA_SOURCE: blank(source.DATA_SOURCE),
    DATABASE_URL: blank(source.DATABASE_URL),
    ENABLE_OPERATOR_ACTIONS: blank(source.ENABLE_OPERATOR_ACTIONS),
    DATABASE_POOL_MAX: blank(source.DATABASE_POOL_MAX),
    AI_PROVIDER: blank(source.AI_PROVIDER),
    OLLAMA_BASE_URL: blank(source.OLLAMA_BASE_URL),
    OLLAMA_MODEL: blank(source.OLLAMA_MODEL),
    AI_TIMEOUT_MS: blank(source.AI_TIMEOUT_MS),
    AI_MAX_RETRIES: blank(source.AI_MAX_RETRIES),
    SESSION_SECRET: blank(source.SESSION_SECRET),
    GOOGLE_CLIENT_ID: blank(source.GOOGLE_CLIENT_ID),
    GOOGLE_CLIENT_SECRET: blank(source.GOOGLE_CLIENT_SECRET),
    MCP_TOOL_TIMEOUT_MS: blank(source.MCP_TOOL_TIMEOUT_MS),
    INTEGRATIONS_ENCRYPTION_KEY: blank(source.INTEGRATIONS_ENCRYPTION_KEY),
    ZOHO_CLIENT_ID: blank(source.ZOHO_CLIENT_ID),
    ZOHO_CLIENT_SECRET: blank(source.ZOHO_CLIENT_SECRET),
    CONNECTOR_SYNC_INTERVAL_SECONDS: blank(source.CONNECTOR_SYNC_INTERVAL_SECONDS),
    OPENAI_API_KEY: blank(source.OPENAI_API_KEY),
    OPENAI_MODEL: blank(source.OPENAI_MODEL),
    OPENAI_TIMEOUT_MS: blank(source.OPENAI_TIMEOUT_MS),
  });
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`);
    throw new EnvError(`Invalid environment configuration. ${problems.join("; ")}`);
  }
  if (result.data.DATA_SOURCE === "memory" && process.env.NODE_ENV === "production") {
    throw new EnvError("DATA_SOURCE=memory is a development mode and is not allowed in production.");
  }
  return result.data;
}

let cached: AppEnv | undefined;
export function getEnv(): AppEnv {
  cached ??= parseEnv(process.env);
  return cached;
}
