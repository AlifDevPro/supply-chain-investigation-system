import { resolveApiKeyTenant } from "@/lib/auth/api-keys";
import { handleIngest } from "@/lib/ingestion/http";
import { forTenant, getLimiters, getRuntime, investigationDeps } from "@/lib/runtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/signals - see docs/signal-ingestion.md. The bearer key is an organization ingest key created under
 * Integrations; the organization comes from the key row. Authentication, limits and errors live in handleIngest.
 */
export async function POST(request: Request): Promise<Response> {
  let tenantId: string | null = null;
  return handleIngest(request, {
    authenticate: async (key) => {
      const base = await getRuntime();
      tenantId = await resolveApiKeyTenant(base.organizations, "ingest", key);
      return tenantId;
    },
    getStore: async () => {
      if (!tenantId) return null;
      const scoped = forTenant(await getRuntime(), tenantId);
      return { repo: scoped.repo, caseIndex: scoped.caseIndex, investigation: investigationDeps(scoped) };
    },
    ...getLimiters(),
  });
}
