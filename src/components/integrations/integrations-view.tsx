import { ConnectedSources } from "./connected-sources";
import { ConnectNotice } from "./connect-notice";
import { IntegrationActivity } from "./integration-activity";
import { IntegrationsHero } from "./integrations-hero";
import { ProviderCatalog } from "./provider-catalog";
import type { IntegrationsViewData } from "./types";

const NOTICE_TEXT: Record<string, string> = {
  unconfigured: "That provider is not configured on this server.",
  encryption_unconfigured: "Token encryption is not configured on this server (INTEGRATIONS_ENCRYPTION_KEY).",
  forbidden: "Only a manager can connect sources.",
  unknown_provider: "That provider cannot be connected.",
  invalid_region: "Choose a valid Zoho data center.",
  limited: "Too many connection attempts. Wait a minute and try again.",
  origin: "Connections must be started from an https address (or localhost in development).",
  state: "The connection request expired or did not match this session. Start again.",
  provider_mismatch: "The provider response did not match the connection that was started. Start again.",
  denied: "Access was not granted at the provider. Nothing was connected.",
  missing_code: "The provider did not return an authorization code. Nothing was connected.",
  scope_denied: "Read-only access was not fully granted, so nothing was connected. Approve every requested permission.",
  exchange_failed: "The provider did not accept the authorization. Nothing was connected.",
  identity_failed:
    "Access was granted but the account could not be read. Nothing was connected. For Zoho, check that the data center you picked matches your account and that Zoho Inventory is set up for it.",
  no_organization:
    "Your Zoho login works, but it has no Zoho Inventory organization yet. Open inventory.zoho.com, finish setting up your organization, then connect again. Nothing was connected.",
};

function noticeText(notice: IntegrationsViewData["notice"], autoSyncSeconds: number): string | null {
  if (!notice) return null;
  if (notice.kind !== "connected") return NOTICE_TEXT[notice.code] ?? null;
  return autoSyncSeconds > 0
    ? "Source connected. New mail and records are checked automatically; the first check starts shortly."
    : "Source connected. Automatic checks are off on this server; ask your administrator to enable them.";
}

/** The page reads at most this many recent signals for the per-system counts. */
export const SIGNAL_COUNT_CAP = 500;

export function IntegrationsView({ data }: { data: IntegrationsViewData }) {
  const signals = data.ingest.bySystem.reduce((n, s) => n + s.count, 0);
  return (
    <div className="space-y-4">
      <ConnectNotice notice={data.notice} text={noticeText(data.notice, data.autoSyncSeconds)} />
      <IntegrationsHero
        connectedProviders={[...new Set(data.connections.map((c) => c.provider))]}
        connectionCount={data.connections.length}
        signalCount={signals >= SIGNAL_COUNT_CAP ? `${SIGNAL_COUNT_CAP}+` : String(signals)}
        encryptionConfigured={data.setup.encryption}
      />
      <ConnectedSources connections={data.connections} canManage={data.canManage} />
      <ProviderCatalog data={data} />
      <IntegrationActivity data={data} />
    </div>
  );
}
