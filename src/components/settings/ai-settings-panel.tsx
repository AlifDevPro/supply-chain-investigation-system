"use client";

import { useActionState } from "react";
import { CheckCircle2, CircleDashed, Sparkles } from "lucide-react";
import { setAiEnabledAction, type AiSettingActionState } from "@/app/(workspace)/settings/actions";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import type { AiStatus } from "@/lib/assistant/types";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function Row({ ok, label, value }: { ok: boolean; label: string; value: React.ReactNode }) {
  const Icon = ok ? CheckCircle2 : CircleDashed;
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-background/60 p-3">
      <Icon aria-hidden="true" className={cn("size-5 shrink-0", ok ? "text-status-verified" : "text-text-tertiary")} />
      <div className="min-w-0">
        <p className="text-dense font-medium">{label}</p>
        <p className="text-xs break-words text-muted-foreground">{value}</p>
      </div>
    </li>
  );
}

/** Organization opt-in for Ask AI. The server action re-checks the manager role; hiding the button is only UX. */
export function AiSettingsPanel({ status, canManage }: { status: AiStatus; canManage: boolean }) {
  const [state, action, pending] = useActionState<AiSettingActionState, FormData>(setAiEnabledAction, { status: "idle" });
  const enabled = status.enabled;
  return (
    <Panel
      id="ai"
      title="Ask AI"
      icon={Sparkles}
      description="When on, members' questions and the records the assistant looks up for them are sent to OpenAI. The assistant can only read, and only this organization's data."
    >
      <div className="space-y-4">
        <ul className="grid gap-2 sm:grid-cols-3" aria-label="Ask AI status">
          <Row ok={status.configured} label="Server key" value={status.configured ? "set" : "not set"} />
          <Row ok={status.configured} label="Model" value={<span className="font-mono">{status.model ?? "not set"}</span>} />
          <Row
            ok={enabled}
            label="Organization access"
            value={
              status.updatedAt ? (
                <>
                  {enabled ? "On" : "Off"} · {status.updatedBy ?? "unknown"} · <time dateTime={status.updatedAt}>{formatDateTime(status.updatedAt)}</time>
                </>
              ) : (
                "Off · never turned on"
              )
            }
          />
        </ul>
        {canManage ? (
          <form action={action} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
            <Button type="submit" variant={enabled ? "outline" : "default"} disabled={pending || (!enabled && !status.configured)}>
              {pending ? "Saving…" : enabled ? "Turn off AI" : "Turn on AI"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {!status.configured
                ? "Set OPENAI_API_KEY and OPENAI_MODEL on the server first."
                : enabled
                  ? "Turning off stops all new questions immediately."
                  : "Questions and looked-up records will be sent to OpenAI."}
            </p>
          </form>
        ) : (
          <p className="text-dense text-muted-foreground">Only a manager can turn AI on or off.</p>
        )}
        {state.status === "error" ? (
          <p role="alert" className="text-dense text-status-conflicted">
            {state.message}
          </p>
        ) : state.status === "saved" ? (
          <p role="status" className="text-dense text-muted-foreground">
            AI turned {state.enabled ? "on" : "off"}.
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
