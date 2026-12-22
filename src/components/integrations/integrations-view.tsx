import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { ConnectedSources } from "./connected-sources";
import { IntegrationActivity } from "./integration-activity";
import { IntegrationsHero } from "./integrations-hero";
import { ProviderCatalog } from "./provider-catalog";
import { SecureByDefault } from "./secure-by-default";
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
  identity_failed: "Access was granted but the account could not be read. Nothing was connected.",
};

function Notice({ notice }: { notice: NonNullable<IntegrationsViewData["notice"]> }) {
  const ok = notice.kind === "connected";
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role={ok ? "status" : "alert"}
      className={
        ok
          ? "flex items-start gap-2.5 rounded-xl border bg-card px-4 py-3 text-dense"
          : "flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-card px-4 py-3 text-dense"
      }
    >
      <Icon className={ok ? "mt-0.5 size-4 text-spark" : "mt-0.5 size-4 text-destructive"} aria-hidden="true" />
      <p>{ok ? "Source connected. Run a first sync to start reading." : NOTICE_TEXT[notice.code]}</p>
    </div>
  );
}

/** The page reads at most this many recent signals for the per-system counts. */
export const SIGNAL_COUNT_CAP = 500;

export function IntegrationsView({ data }: { data: IntegrationsViewData }) {
  const signals = data.ingest.bySystem.reduce((n, s) => n + s.count, 0);
  return (
    <div className="space-y-4">
      {data.notice ? <Notice notice={data.notice} /> : null}
      <IntegrationsHero
        connectedProviders={[...new Set(data.connections.map((c) => c.provider))]}
        connectionCount={data.connections.length}
        signalCount={signals >= SIGNAL_COUNT_CAP ? `${SIGNAL_COUNT_CAP}+` : String(signals)}
      />
      <ConnectedSources connections={data.connections} canManage={data.canManage} />
      <ProviderCatalog data={data} />
      <SecureByDefault encryptionConfigured={data.setup.encryption} />
      <IntegrationActivity data={data} />
    </div>
  );
}
