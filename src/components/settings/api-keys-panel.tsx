"use client";

import { useActionState } from "react";
import { Check, KeyRound } from "lucide-react";
import { createApiKeyAction, revokeApiKeyAction, type ApiKeyActionState } from "@/app/(workspace)/settings/actions";
import { CopyField } from "@/components/common/copy-field";
import { InfoHint } from "@/components/common/info-hint";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

export type ApiKeyView = {
  id: string;
  kind: "ingest" | "mcp";
  label: string;
  createdAt: string;
  revokedAt: string | null;
};

const KIND_LABEL = { ingest: "Ingest API", mcp: "MCP read-only" } as const;
const KIND_HELP = {
  ingest: "Send signals to POST /api/signals with Authorization: Bearer <key>.",
  mcp: "Read-only MCP tools at /api/mcp, scoped to this organization.",
} as const;

function CreatedKey({ state }: { state: Extract<ApiKeyActionState, { status: "created" }> }) {
  return (
    <div role="status" className="space-y-2 rounded-xl border border-status-verified/30 bg-status-verified/5 p-3">
      <p className="flex items-center gap-1.5 text-dense font-medium text-foreground">
        <Check aria-hidden="true" className="size-4 text-status-verified" />“{state.label}” created · shown once
      </p>
      <CopyField value={state.key} label={`${KIND_LABEL[state.kind]} key`} />
    </div>
  );
}

function RevokeButton({ id, label }: { id: string; label: string }) {
  const [state, action, pending] = useActionState<ApiKeyActionState, FormData>(revokeApiKeyAction, { status: "idle" });
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="keyId" value={id} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending} aria-label={`Revoke key ${label}`}>
        {pending ? "Revoking…" : "Revoke"}
      </Button>
      {state.status === "error" ? (
        <span role="alert" className="text-xs text-status-conflicted">
          {state.message}
        </span>
      ) : null}
    </form>
  );
}

export function ApiKeysPanel({ keys, canManage }: { keys: ApiKeyView[]; canManage: boolean }) {
  const [state, action, pending] = useActionState<ApiKeyActionState, FormData>(createApiKeyAction, { status: "idle" });
  const active = keys.filter((k) => !k.revokedAt);
  const revoked = keys.filter((k) => k.revokedAt);
  return (
    <Panel
      id="api-keys"
      title="API keys"
      icon={KeyRound}
      description="Organization keys for server-to-server ingest and read-only MCP access. Only a SHA-256 digest is stored; a new key is shown once."
    >
      <div className="space-y-4">
        {canManage ? (
          <form action={action} className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-end">
            <label className="space-y-1 text-dense">
              <span className="font-medium">Kind</span>
              <select
                name="kind"
                defaultValue="ingest"
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-xs focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <option value="ingest">Ingest API</option>
                <option value="mcp">MCP read-only</option>
              </select>
            </label>
            <label className="space-y-1 text-dense">
              <span className="font-medium">Label</span>
              <Input name="label" required minLength={2} maxLength={60} placeholder="e.g. Warehouse scanner bridge" />
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create key"}
            </Button>
          </form>
        ) : (
          <p className="text-dense text-muted-foreground">Only a manager can create or revoke keys.</p>
        )}
        {state.status === "created" ? <CreatedKey state={state} /> : null}
        {state.status === "error" ? (
          <p role="alert" className="text-dense text-status-conflicted">
            {state.message}
          </p>
        ) : null}

        {active.length === 0 ? (
          <p className="text-dense text-muted-foreground">No active keys</p>
        ) : (
          <ul className="divide-y rounded-xl border" aria-label="Active API keys">
            {active.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-dense font-medium">
                    {k.label}
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal">{KIND_LABEL[k.kind]}</span>
                    <InfoHint label={KIND_LABEL[k.kind]}>{KIND_HELP[k.kind]}</InfoHint>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <time dateTime={k.createdAt}>{formatDateTime(k.createdAt)}</time>
                  </p>
                </div>
                {canManage ? <RevokeButton id={k.id} label={k.label} /> : null}
              </li>
            ))}
          </ul>
        )}
        {revoked.length > 0 ? (
          <p className="text-xs text-muted-foreground">{revoked.length} revoked</p>
        ) : null}
      </div>
    </Panel>
  );
}
