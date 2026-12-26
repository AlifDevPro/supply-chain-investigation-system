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
    <li className="flex items-center gap-3 rounded-xl bg-muted/60 p-3">
      <Icon aria-hidden="true" className={cn("size-5 shrink-0", ok ? "text-status-verified" : "text-text-tertiary")} />
      <div className="min-w-0">
        <p className="text-dense font-medium">{label}</p>
        <p className="text-xs break-words text-muted-foreground">{value}</p>
      </div>
    </li>
  );
}

const PROVIDER_TEXT: Record<AiStatus["provider"], string> = {
  none: "Off (AI_PROVIDER=none)",
  mock: "Mock only (no model for Ask AI)",
  ollama: "Local model (Ollama, on this server)",
  openai: "OpenAI (remote)",
};

/** Organization opt-in for every AI feature. The server action re-checks the manager role; hiding the button is only UX. */
export function AiSettingsPanel({ status, canManage }: { status: AiStatus; canManage: boolean }) {
  const [state, action, pending] = useActionState<AiSettingActionState, FormData>(setAiEnabledAction, { status: "idle" });
  const enabled = status.enabled;
  const destination = status.remote ? "sent to OpenAI" : "processed by the local model on this server";
  return (
    <Panel
      id="ai"
      title="AI"
      icon={Sparkles}
      description={`Ask AI, Gmail inbox screening, decision summaries, fact extraction and information requests use the provider set on the server (AI_PROVIDER). When on, members' questions, ambiguous inbox subjects and excerpts (including potentially unrelated mail), case findings, signal text and the records the AI looks up are ${destination}. AI can only read, and only this organization's data.`}
    >
      <div className="space-y-4">
        <ul className="grid gap-2 sm:grid-cols-3" aria-label="AI status">
          <Row ok={status.configured} label="Provider" value={PROVIDER_TEXT[status.provider]} />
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
                ? "Set AI_PROVIDER=openai (with OPENAI_API_KEY and OPENAI_MODEL) or AI_PROVIDER=ollama (with OLLAMA_MODEL) on the server first."
                : enabled
                  ? "Turning off stops all new AI requests immediately."
                  : `Questions, signal text and looked-up records will be ${destination}.`}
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
