"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { RefreshCw, Unplug } from "lucide-react";
import {
  disconnectSource,
  syncNow,
  updateGmailLabel,
  type IntegrationActionState,
} from "@/app/(workspace)/integrations/actions";
import { StatusChip } from "@/components/status/chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatDateTime } from "@/lib/format";
import { providerById, ZOHO_REGIONS } from "@/lib/integrations/providers/registry";
import { cn } from "@/lib/utils";
import { connectionStatus, errorText } from "./connection-status";
import type { ConnectionView } from "./types";

const IDLE: IntegrationActionState = { status: "idle" };

function Pending({ idle, busy, ...props }: { idle: React.ReactNode; busy: string } & React.ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending ? busy : idle}
    </Button>
  );
}

export function ActionMessage({ state }: { state: IntegrationActionState }) {
  if (state.status === "idle") return null;
  return (
    <p role="status" className={cn("text-dense", state.status === "error" ? "text-destructive" : "text-muted-foreground")}>
      {state.message}
    </p>
  );
}

export function SyncNowForm({ connectionId, size = "sm" }: { connectionId: string; size?: "sm" | "default" }) {
  const [state, action] = useActionState(syncNow, IDLE);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="connectionId" value={connectionId} />
      <Pending
        size={size}
        variant="outline"
        busy="Syncing…"
        idle={
          <>
            <RefreshCw aria-hidden="true" />
            Sync now
          </>
        }
      />
      <ActionMessage state={state} />
    </form>
  );
}

function LabelForm({ connection }: { connection: ConnectionView }) {
  const [state, action] = useActionState(updateGmailLabel, IDLE);
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="connectionId" value={connection.id} />
      <label htmlFor={`label-${connection.id}`} className="text-dense font-semibold">
        Gmail label to read
      </label>
      <div className="flex gap-2">
        <Input id={`label-${connection.id}`} name="label" defaultValue={connection.gmailLabel ?? "Suppliers"} maxLength={60} required className="h-9" />
        <Pending size="sm" variant="outline" busy="Saving…" idle="Save" className="h-9" />
      </div>
      <p className="text-xs text-muted-foreground">Changing the label restarts from a 14-day scan of the new label.</p>
      <ActionMessage state={state} />
    </form>
  );
}

function DisconnectForm({ connection }: { connection: ConnectionView }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState(disconnectSource, IDLE);
  if (state.status === "done") return <ActionMessage state={state} />;
  return (
    <div className="space-y-2 rounded-xl border border-destructive/30 p-3.5">
      <p className="text-dense font-semibold">Disconnect</p>
      <p className="text-xs text-muted-foreground">
        Revokes access at the provider and erases the stored token. Signals and records already imported stay, with their provenance.
      </p>
      {confirming ? (
        <form action={action} className="flex flex-wrap gap-2">
          <input type="hidden" name="connectionId" value={connection.id} />
          <Pending size="sm" variant="destructive" busy="Disconnecting…" idle={`Disconnect ${connection.accountLabel}`} />
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(true)}>
          <Unplug aria-hidden="true" />
          Disconnect…
        </Button>
      )}
      <ActionMessage state={state} />
    </div>
  );
}

export function ConnectionSheet({ connection, canManage, trigger }: { connection: ConnectionView; canManage: boolean; trigger: React.ReactNode }) {
  const provider = providerById(connection.provider)!;
  const status = connectionStatus(connection);
  const region = ZOHO_REGIONS.find((r) => r.id === connection.region)?.label;
  return (
    <Sheet>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl border bg-background shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element -- local static SVG */}
              <img src={provider.logo} alt="" className="size-5" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="truncate">{connection.accountLabel}</SheetTitle>
              <SheetDescription>{provider.name}</SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-6">
          <div className="space-y-1.5">
            <StatusChip {...status} />
            {connection.lastErrorClass ? <p className="text-dense text-muted-foreground">{errorText(connection.lastErrorClass)}</p> : null}
          </div>

          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-dense">
            <dt className="text-muted-foreground">Connected by</dt>
            <dd>{connection.connectedBy}</dd>
            <dt className="text-muted-foreground">Connected</dt>
            <dd className="font-mono text-xs">{formatDateTime(connection.createdAt)}</dd>
            <dt className="text-muted-foreground">Last sync attempt</dt>
            <dd className="font-mono text-xs">{connection.lastSyncAt ? formatDateTime(connection.lastSyncAt) : "never"}</dd>
            {region ? (
              <>
                <dt className="text-muted-foreground">Data center</dt>
                <dd>{region}</dd>
              </>
            ) : null}
            {connection.organizationName ? (
              <>
                <dt className="text-muted-foreground">Zoho organization</dt>
                <dd>{connection.organizationName}</dd>
              </>
            ) : null}
            {connection.gmailLabel ? (
              <>
                <dt className="text-muted-foreground">Label</dt>
                <dd>{connection.gmailLabel}</dd>
              </>
            ) : null}
          </dl>

          <section aria-labelledby={`scopes-${connection.id}`}>
            <h3 id={`scopes-${connection.id}`} className="text-dense font-semibold">
              Granted scopes
            </h3>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {connection.scopes.map((s) => (
                <li key={s} className="rounded-md border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {s.replace("https://www.googleapis.com/auth/", "")}
                </li>
              ))}
            </ul>
          </section>

          {canManage ? (
            <>
              <SyncNowForm connectionId={connection.id} />
              {connection.provider === "gmail" ? <LabelForm connection={connection} /> : null}
            </>
          ) : (
            <p className="text-dense text-muted-foreground">Only a manager can sync, change or disconnect this source.</p>
          )}

          <section aria-labelledby={`runs-${connection.id}`}>
            <h3 id={`runs-${connection.id}`} className="text-dense font-semibold">
              Recent syncs
            </h3>
            {connection.runs.length === 0 ? (
              <p className="mt-1.5 text-dense text-text-tertiary">No sync has run yet.</p>
            ) : (
              <table className="mt-1.5 w-full text-left text-xs">
                <thead className="text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-1 font-medium">When</th>
                    <th scope="col" className="py-1 font-medium">Result</th>
                    <th scope="col" className="py-1 text-right font-medium">Signals</th>
                  </tr>
                </thead>
                <tbody>
                  {connection.runs.map((r) => (
                    <tr key={r.id} className="border-t border-border/70">
                      <td className="py-1.5 font-mono">{formatDateTime(r.at)}</td>
                      <td className={cn("py-1.5", r.status === "failed" && "text-destructive")}>
                        {r.status}
                        {r.errorClass ? ` · ${r.errorClass}` : ""}
                      </td>
                      <td className="num py-1.5 text-right font-mono">{r.signalsIngested}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {canManage ? <DisconnectForm connection={connection} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
