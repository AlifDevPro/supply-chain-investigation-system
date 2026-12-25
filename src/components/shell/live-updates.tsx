"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { parseLiveMessage } from "@/lib/live/protocol";

type LiveState = "connecting" | "live" | "disconnected";

const LiveContext = createContext<{ state: LiveState; subscribe: (listener: () => void) => () => void } | null>(null);

const REFRESH_MS = 400;
const MAX_BACKOFF_MS = 15_000;

export function useLiveUpdates() {
  return useContext(LiveContext);
}

function socketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/live`;
}

/**
 * One WebSocket per workspace tab. The server pushes only recorded event ids for this organization.
 * Pages refresh from the store; the socket never carries the records themselves.
 */
export function LiveUpdatesProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<LiveState>("connecting");
  const listeners = useRef(new Set<() => void>());
  const refreshTimer = useRef<number | null>(null);

  useEffect(() => {
    let closed = false;
    let socket: WebSocket | null = null;
    let attempt = 0;
    let retry: number | null = null;
    const seen = new Set<string>();

    const notify = () => {
      for (const listener of listeners.current) listener();
      if (refreshTimer.current !== null) return;
      refreshTimer.current = window.setTimeout(() => {
        refreshTimer.current = null;
        router.refresh();
      }, REFRESH_MS);
    };

    const connect = () => {
      if (closed) return;
      setState(attempt === 0 ? "connecting" : "disconnected");
      socket = new WebSocket(socketUrl());
      socket.addEventListener("open", () => {
        attempt = 0;
        setState("live");
        // Re-read once the socket is up, including after a reconnect that may have missed events.
        notify();
      });
      socket.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(event.data);
        } catch {
          return;
        }
        const message = parseLiveMessage(parsed);
        if (!message || message.type === "hello") return;
        if (message.type === "error") {
          setState("disconnected");
          return;
        }
        const fresh = message.events.filter((item) => !seen.has(item.id));
        for (const item of fresh) seen.add(item.id);
        if (fresh.length > 0) notify();
      });
      socket.addEventListener("close", () => {
        if (closed) return;
        setState("disconnected");
        const wait = Math.min(MAX_BACKOFF_MS, 500 * 2 ** attempt);
        attempt += 1;
        retry = window.setTimeout(connect, wait);
      });
    };

    connect();
    return () => {
      closed = true;
      if (retry !== null) window.clearTimeout(retry);
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current);
      socket?.close();
    };
  }, [router]);

  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const value = useMemo(() => ({ state, subscribe }), [state, subscribe]);

  return (
    <LiveContext.Provider value={value}>
      {state === "disconnected" ? (
        <p role="status" className="bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground">
          Live updates are disconnected. The page will catch up when the connection returns.
        </p>
      ) : null}
      {children}
    </LiveContext.Provider>
  );
}
