import "server-only";
import { createHash } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolveApiKeyTenant } from "@/lib/auth/api-keys";
import { logEvent } from "@/lib/log";
import { forTenant, getMcpLimiter, getRuntime, mcpHostDeps } from "@/lib/runtime";
import { createMcpServer } from "./create-server";

const digest = (text: string) => createHash("sha256").update(text, "utf8").digest();

function bearer(request: Request): string | null {
  const match = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

function json(status: number, body: unknown, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * Authenticated MCP over Streamable HTTP (JSON responses). The organization comes from the MCP key row.
 */
export async function handleMcpHttp(request: Request): Promise<Response> {
  const presented = bearer(request);
  let base;
  try {
    base = await getRuntime();
  } catch {
    return json(503, { error: { code: "store_unavailable", message: "The store is unavailable." } });
  }
  const tenantId = presented === null ? null : await resolveApiKeyTenant(base.organizations, "mcp", presented);
  if (presented === null || tenantId === null) {
    logEvent("warn", "mcp.unauthorized");
    return json(401, { error: { code: "unauthorized", message: "A valid MCP bearer key is required." } }, {
      "www-authenticate": "Bearer",
    });
  }

  const rate = getMcpLimiter().check(digest(presented).toString("hex"));
  if (!rate.allowed) {
    logEvent("warn", "mcp.rate_limited");
    return json(429, { error: { code: "rate_limited", message: "Too many MCP requests." } }, {
      "retry-after": String(rate.retryAfterSeconds),
    });
  }

  const runtime = forTenant(base, tenantId);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  const server = createMcpServer(mcpHostDeps(runtime), { kind: "mcp_key", id: "mcp_key" });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close().catch(() => undefined);
  }
}
