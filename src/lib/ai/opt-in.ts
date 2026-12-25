import type { AssistantRepository } from "@/lib/store/assistant-types";

/** Whether an organization turned AI on (Settings → Organization). Remote providers are never called without it. */
export function aiOptIn(stores: { assistant: Pick<AssistantRepository, "getSettings"> }): (tenantId: string) => Promise<boolean> {
  return async (tenantId) => (await stores.assistant.getSettings(tenantId))?.enabled ?? false;
}
