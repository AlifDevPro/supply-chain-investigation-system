"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Bell, MessageCircleQuestion, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDateTime } from "@/lib/format";
import type { NotificationSummary } from "@/lib/information/view";
import { useLiveUpdates } from "./live-updates";

/** How often the open questions are re-read while the tab is visible. */
export const NOTIFICATION_POLL_MS = 15_000;
const TOAST_MS = 12_000;
const MAX_TOASTS = 3;

type Toast = { id: string; title: string; href: string; source: string | null };

const NotificationsContext = createContext<NotificationSummary | null>(null);

export function useNotifications(): NotificationSummary | null {
  return useContext(NotificationsContext);
}

function isSummary(value: unknown): value is NotificationSummary {
  const v = value as NotificationSummary | null;
  return !!v && typeof v.openQuestions === "number" && Array.isArray(v.items);
}

/** Pages whose content includes open questions; they refresh when the questions change. */
const REFRESH_ON_CHANGE = /^\/(review|investigations|overview|live-activity)(\/|$)/;

/**
 * Keeps the open-question count and list current. The live socket re-reads them when a recorded event arrives.
 * Polling remains only while the socket is disconnected, and the list is also re-read when the tab becomes visible.
 * Shows a notice for each question that appears while the app is open.
 */
export function NotificationsProvider({ initial, children }: { initial: NotificationSummary | null; children: React.ReactNode }) {
  const [summary, setSummary] = useState(initial);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef(new Set(initial?.items.map((i) => i.id) ?? []));
  const count = useRef(initial?.openQuestions ?? null);
  const pathname = usePathname();
  const router = useRouter();
  const live = useLiveUpdates();
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);

  const poll = useCallback(async () => {
    let next: NotificationSummary;
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const body: unknown = await res.json();
      if (!isSummary(body)) return;
      next = body;
    } catch {
      return;
    }
    const fresh = next.items.filter((i) => !seen.current.has(i.id));
    for (const i of next.items) seen.current.add(i.id);
    if (fresh.length) {
      setToasts((t) => [...fresh.map(({ id, title, href, source }) => ({ id, title, href, source })), ...t].slice(0, MAX_TOASTS));
    }
    if (count.current !== next.openQuestions && REFRESH_ON_CHANGE.test(path.current)) router.refresh();
    count.current = next.openQuestions;
    setSummary(next);
  }, [router]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void poll();
    };
    // The socket is the live path. Polling remains only while it is disconnected, so a dropped socket does not freeze the bell.
    const timer = live?.state === "live" ? null : window.setInterval(tick, NOTIFICATION_POLL_MS);
    const unsubscribe = live?.subscribe(() => void poll());
    document.addEventListener("visibilitychange", tick);
    return () => {
      if (timer !== null) window.clearInterval(timer);
      unsubscribe?.();
      document.removeEventListener("visibilitychange", tick);
    };
  }, [poll, live]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setTimeout(() => setToasts((t) => t.slice(0, -1)), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  const dismiss = (id: string) => setToasts((t) => t.filter((x) => x.id !== id));

  return (
    <NotificationsContext.Provider value={summary}>
      {children}
      <div aria-live="polite" aria-label="Notifications" className="pointer-events-none fixed top-16 right-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} role="status" className="pointer-events-auto flex gap-3 rounded-xl border bg-card p-3.5 shadow-float">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-status-assumed-bg">
              <MessageCircleQuestion aria-hidden="true" className="size-4 text-status-assumed" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">New question for your team</p>
              <p className="truncate text-dense text-muted-foreground" title={t.title}>
                {t.source ? `${t.source}: ` : ""}
                {t.title}
              </p>
              <Link href={t.href} onClick={() => dismiss(t.id)} className="mt-1.5 inline-block text-dense font-medium text-primary underline-offset-2 hover:underline">
                Answer now
              </Link>
            </div>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss notice" className="self-start rounded-md p-0.5 text-muted-foreground hover:text-foreground">
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </NotificationsContext.Provider>
  );
}

/** Header bell: open questions for the team, newest first, each linking to its answer form. */
export function NotificationsBell() {
  const summary = useNotifications();
  const count = summary?.openQuestions ?? null;
  const label =
    count === null ? "Questions for your team (unavailable)" : count === 0 ? "No questions waiting" : `${count} question${count === 1 ? "" : "s"} waiting for your team`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative" aria-label={label} title={label}>
          <Bell aria-hidden="true" />
          {count ? (
            <span className="num absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {count > 99 ? "99+" : count}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="space-y-0.5 font-normal">
          <div className="text-sm font-medium">Questions for your team</div>
          <div className="text-xs text-muted-foreground">
            {count === null ? "Could not be loaded right now." : count === 0 ? "Nothing needs an answer." : "Messages we could not understand or verify on our own."}
          </div>
        </DropdownMenuLabel>
        {summary && summary.items.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            {summary.items.map((i) => (
              <DropdownMenuItem key={i.id} asChild className="items-start">
                <Link href={i.href} className="flex flex-col items-start gap-0.5">
                  <span className="line-clamp-2 text-dense font-medium">{i.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {i.source ? `${i.source} · ` : ""}
                    {i.questions} question{i.questions === 1 ? "" : "s"} · {formatDateTime(i.createdAt)}
                  </span>
                </Link>
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/review" className="justify-center text-dense font-medium text-primary">
            Open Review Queue
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
