/** Client-safe view of Integrations page data. Never contains tokens or token ciphertext. */
import type { ConnectableProviderId } from "@/lib/integrations/providers/registry";

export type ConnectorRunView = {
  id: string;
  connectionId: string | null;
  connectorId: string;
  status: "completed" | "failed" | "skipped";
  at: string;
  durationMs: number | null;
  signalsIngested: number;
  errorClass: string | null;
  httpStatusClass: string | null;
  metadata: Record<string, string | number | boolean>;
};

export type ConnectionView = {
  id: string;
  provider: ConnectableProviderId;
  accountLabel: string;
  status: "active" | "error" | "revoked";
  scopes: string[];
  region: string | null;
  /** Gmail label read by syncs. */
  gmailLabel: string | null;
  /** Zoho organization name. */
  organizationName: string | null;
  connectedBy: string;
  createdAt: string;
  lastSyncAt: string | null;
  lastErrorClass: string | null;
  revokedAt: string | null;
  /** Which OAuth app issued the tokens. */
  credentialSource: "platform" | "organization";
  runs: ConnectorRunView[];
};

/** An organization's own OAuth app. Only a masked client ID is sent to the browser; never the secret. */
export type OwnAppView = { clientIdHint: string; updatedAt: string; inUse: number };

export type IntegrationsViewData = {
  canManage: boolean;
  setup: {
    /** INTEGRATIONS_ENCRYPTION_KEY is set. */
    encryption: boolean;
    /** The server has a platform OAuth app for the provider. */
    platform: Record<ConnectableProviderId, boolean>;
    /** The organization's own OAuth app, which takes precedence over the platform app. */
    ownApps: Record<ConnectableProviderId, OwnAppView | null>;
  };
  connections: ConnectionView[];
  /** How often the server checks connected sources by itself, in seconds. 0 means automatic checking is off. */
  autoSyncSeconds: number;
  ingest: {
    activeKeys: number;
    bySystem: Array<{ system: string; count: number; lastReceived: string }>;
  };
  mcp: {
    activeKeys: number;
    tools: Array<{ name: string; description: string }>;
    recentCalls: Array<{ id: string; toolName: string; status: string; at: string; durationMs: number | null; errorClass: string | null }>;
  };
  /** Result of a connect attempt from the OAuth redirect, if any. */
  notice: { kind: "connected" | "error"; code: string } | null;
};
