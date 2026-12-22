/**
 * Stdio MCP server for Cursor / MCP Inspector. Inherits process env (never browser-exposed).
 * Run: npm run mcp -- --tenant <organization-id> (every tool call is scoped to that organization)
 * Requires DATA_SOURCE=memory or database and a store with business records.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "@/lib/mcp/create-server";
import { EnvError, parseEnv } from "@/lib/env";
import { forTenant, getRuntime, mcpHostDeps } from "@/lib/runtime";
import { tenantArg } from "./tenant-arg";

async function main() {
  try {
    parseEnv(process.env);
  } catch (error) {
    console.error(error instanceof EnvError ? error.message : "Invalid environment.");
    process.exit(1);
  }
  const tenantId = tenantArg("npm run mcp -- --tenant <organization-id>");
  const base = await getRuntime();
  if (!base) {
    console.error("No store is configured.");
    process.exit(1);
  }
  const server = createMcpServer(mcpHostDeps(forTenant(base, tenantId)), { kind: "stdio", id: "stdio" });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "MCP server failed.");
  process.exit(1);
});
