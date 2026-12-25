"use client";

import { useLiveUpdates } from "@/components/shell/live-updates";

/** Connection state for this investigation. The wash and pulse follow the real workspace socket. */
export function InvestigationLiveMark() {
  const live = useLiveUpdates();
  if (!live) return null;
  const state = live.state;
  const label = state === "live" ? "Live" : state === "connecting" ? "Connecting" : "Paused";
  return (
    <span className="investigation-live" data-live={state}>
      <span className="investigation-live-dot" aria-hidden="true" />
      <span>{label}</span>
      <span className="sr-only">
        {state === "live"
          ? "This investigation updates when a new event is recorded."
          : state === "connecting"
            ? "Connecting live updates."
            : "Live updates are paused."}
      </span>
    </span>
  );
}
