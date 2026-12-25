export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startConnectorAutoSync } = await import("@/lib/integrations/auto-sync");
  startConnectorAutoSync();
}
