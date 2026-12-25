"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ActivityFlow } from "./activity-flow";
import { FLOW_OUTCOMES, type ActivityFlowModel, type FlowStep } from "./flow";
import { useLiveUpdates } from "@/components/shell/live-updates";

const POLL_MS = 5_000;

function isStep(v: unknown): v is FlowStep {
  if (!v || typeof v !== "object") return false;
  const s = v as FlowStep;
  return typeof s.signalId === "string" && typeof s.sourceKey === "string" && FLOW_OUTCOMES.includes(s.outcome) && typeof s.title === "string" && typeof s.receivedAt === "string";
}

function isModel(v: unknown): v is ActivityFlowModel {
  if (!v || typeof v !== "object") return false;
  const m = v as ActivityFlowModel;
  return typeof m.total === "number" && Array.isArray(m.sources) && Array.isArray(m.signals) && m.signals.every(isStep) && m.outcomes !== undefined;
}

/** Reads recorded signal flow and feeds ActivityFlow. Animation happens only when a new signal id appears. */
export function ActivityFlowLive({ initial }: { initial: ActivityFlowModel }) {
  const router = useRouter();
  const live = useLiveUpdates();
  const [model, setModel] = useState(initial);
  const [watching, setWatching] = useState(true);
  const known = useRef(new Set(initial.signals.map((s) => s.signalId)));

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/activity-flow", { cache: "no-store" });
        if (cancelled) return;
        if (!res.ok) {
          setWatching(false);
          return;
        }
        const body: unknown = await res.json();
        if (cancelled) return;
        const flow = body && typeof body === "object" && "flow" in body ? (body as { flow: unknown }).flow : null;
        if (!isModel(flow)) {
          setWatching(false);
          return;
        }
        setWatching(true);
        setModel(flow);
        const arrived = flow.signals.some((s) => !known.current.has(s.signalId));
        known.current = new Set(flow.signals.map((s) => s.signalId));
        if (arrived) router.refresh();
      } catch {
        if (!cancelled) setWatching(false);
      }
    };
    const id = live?.state === "live" ? null : window.setInterval(() => void tick(), POLL_MS);
    const unsubscribe = live?.subscribe(() => void tick());
    document.addEventListener("visibilitychange", tick);
    return () => {
      cancelled = true;
      if (id !== null) window.clearInterval(id);
      unsubscribe?.();
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, live]);

  return <ActivityFlow model={model} watching={watching} />;
}
