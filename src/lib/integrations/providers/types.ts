import type { SignalInput } from "@/lib/domain/signal-input";
import type { PurchaseOrderRecord } from "@/lib/investigation/records";
import type { BusinessDataset } from "@/lib/store/business-dataset";
import type { ConnectionRow, ConnectionSettings } from "@/lib/store/connection-types";
import type { FetchLike } from "../fetch";

/** Per-sync bounds: a single sync never reads more than this many provider records. */
export const MAX_RECORDS_PER_SYNC = 25;

export interface ProviderCall {
  accessToken: string;
  /** Zoho API base for the connection's region; null for Gmail. */
  apiBase: string | null;
  fetchImpl?: FetchLike;
  now: Date;
}

export interface AccountIdentity {
  accountLabel: string;
  settings: ConnectionSettings;
}

export interface SyncBatch {
  signals: SignalInput[];
  /** Business records to upsert (Zoho), or null. */
  records: BusinessDataset | null;
  /** Next cursor; undefined keeps the stored one. */
  cursor: string | null | undefined;
  /** Safe counts only: never message content, addresses or tokens. */
  metadata: Record<string, string | number | boolean>;
}

export interface SyncContext extends ProviderCall {
  connection: ConnectionRow;
  /** The organization's current purchase order, to detect changes reported by the ERP. */
  previousPurchaseOrder: (id: string) => Promise<PurchaseOrderRecord | null>;
  /** Null uses the static filter. A rejected call stops sync before advancing the cursor. */
  classifier?: (text: string) => Promise<boolean | null>;
  /** Exact tenant-scoped match from the sender to a previously synced Zoho vendor contact. */
  supplierByEmail?: (email: string) => Promise<{ id: string; name: string } | null>;
}

export interface ProviderAdapter {
  /** Changes when an adapter's persisted record mapping needs one bounded backfill. */
  syncVersion?: string;
  identify(call: ProviderCall): Promise<AccountIdentity>;
  fetchBatch(ctx: SyncContext): Promise<SyncBatch>;
}
