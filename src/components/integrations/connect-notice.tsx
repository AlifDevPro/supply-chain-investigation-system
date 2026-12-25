"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { IntegrationsViewData } from "./types";

type Notice = NonNullable<IntegrationsViewData["notice"]>;

/**
 * The result of the last connect attempt. It is shown for this visit only: the `connected`/`error` query is removed
 * from the address bar, so a reload or refresh never shows an old result as if it were new.
 */
export function ConnectNotice({ notice, text }: { notice: Notice | null; text: string | null }) {
  const [shown, setShown] = useState<{ notice: Notice; text: string } | null>(notice && text ? { notice, text } : null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("connected") && !url.searchParams.has("error")) return;
    url.searchParams.delete("connected");
    url.searchParams.delete("error");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  if (!shown) return null;
  const ok = shown.notice.kind === "connected";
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
      <Icon className={ok ? "mt-0.5 size-4 shrink-0 text-spark" : "mt-0.5 size-4 shrink-0 text-destructive"} aria-hidden="true" />
      <p className="flex-1">{shown.text}</p>
      <button
        type="button"
        onClick={() => setShown(null)}
        aria-label="Dismiss"
        className="-m-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <X aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  );
}
