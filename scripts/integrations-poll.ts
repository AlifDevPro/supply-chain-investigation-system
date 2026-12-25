/**
 * Checks Gmail and Zoho Inventory connections that are not revoked once, across organizations, oldest check first.
 * The running server already does this automatically (CONNECTOR_SYNC_INTERVAL_SECONDS); use this script only
 * where no long-running server exists, for example from cron: npm run integrations:poll
 * Optional limit: npm run integrations:poll -- 20
 */
import { syncConnection } from "@/lib/integrations/connections";
import { EnvError, parseEnv } from "@/lib/env";
import { connectionSyncDeps, forTenant, getRuntime } from "@/lib/runtime";

const DEFAULT_LIMIT = 25;

async function main() {
  try {
    parseEnv(process.env);
  } catch (error) {
    console.error(error instanceof EnvError ? error.message : "Invalid environment.");
    process.exit(1);
  }
  const base = await getRuntime();
  if (!base.vault) {
    console.error("INTEGRATIONS_ENCRYPTION_KEY is not set; connected sources cannot be read.");
    process.exit(1);
  }
  const arg = Number(process.argv[2]);
  const limit = Number.isInteger(arg) && arg > 0 && arg <= 200 ? arg : DEFAULT_LIMIT;
  const connections = await base.connections.listActiveForSync(limit);
  if (connections.length === 0) {
    console.log("No active connections.");
    return;
  }
  let failed = 0;
  for (const connection of connections) {
    const deps = connectionSyncDeps(forTenant(base, connection.tenantId))!;
    const { run } = await syncConnection(deps, connection, null);
    if (run.status === "failed") failed += 1;
    console.log(
      `${connection.provider} ${connection.id} (tenant ${connection.tenantId}): ${run.status}` +
        `; signals=${run.signalsIngested}` +
        `${run.errorClass ? `; error=${run.errorClass}` : ""}` +
        `; run=${run.id}`,
    );
  }
  if (failed > 0) process.exitCode = 2;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Poll failed.");
  process.exit(1);
});
