"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardCheck, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OperatorAction, type OperatorAvailability } from "@/components/investigation/operator-action";
import { InvestigationLiveMark } from "@/components/investigation/investigation-live-mark";
import { SeverityIndicator } from "@/components/status/severity-indicator";
import type { Role } from "@/lib/auth/roles";
import type { ReviewQueueItem } from "@/lib/derive";
import { formatDateTime } from "@/lib/format";
import type { InformationRequestView } from "@/lib/information/view";
import { readableCaseText, readableReviewReason } from "@/lib/investigation/display-text";
import { InformationRequestCard } from "./information-requests";
import { ReviewDecisionButtons } from "./review-decision-buttons";

type QueueEntry =
  | { key: string; type: "question"; request: InformationRequestView }
  | { key: string; type: "item"; item: ReviewQueueItem };

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function entryTitle(entry: QueueEntry) {
  return entry.type === "question" ? entry.request.title : entry.item.title;
}

function entryLabel(entry: QueueEntry) {
  if (entry.type === "question") return "Question";
  return entry.item.kind === "case" ? "Case" : "Held signal";
}

function FocusedItem({
  item,
  operator,
  role,
  persisted,
}: {
  item: ReviewQueueItem;
  operator: OperatorAvailability;
  role: Role;
  persisted: boolean;
}) {
  const href = item.kind === "case" ? `/investigations/${item.id}` : "/live-activity";
  return (
    <article className="review-queue-focus" aria-labelledby={`review-${item.kind}-${item.id}-title`}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{item.kind === "case" ? "Case" : "Held signal"}</span>
        <Link href={href} className="font-mono text-foreground underline-offset-2 hover:underline">
          {item.id}
        </Link>
        {item.severity ? <SeverityIndicator severity={item.severity} /> : <span>Severity not assigned</span>}
      </div>
      <h2 id={`review-${item.kind}-${item.id}-title`} className="mt-2 text-xl font-semibold tracking-tight">
        {item.title}
      </h2>
      <dl className="review-queue-facts">
        <div>
          <dt>Why it is here</dt>
          <dd>
            {item.kind === "case"
              ? item.reason
                  .split(";")
                  .map((part) => readableReviewReason(part.trim()))
                  .filter(Boolean)
                  .join(" ")
              : item.reason}
          </dd>
        </div>
        <div>
          <dt>Waiting</dt>
          <dd>
            {item.ageHours === null ? "Not measured" : `${item.ageHours} h`}
            <time dateTime={item.at} className="mt-0.5 block text-xs text-muted-foreground">
              {formatDateTime(item.at)}
            </time>
          </dd>
        </div>
        <div>
          <dt>Next</dt>
          <dd>{readableCaseText(item.nextStep)}</dd>
        </div>
      </dl>
      {item.kind === "held_signal" && item.signalId ? (
        <div className="mt-4">
          <OperatorAction kind="open" id={item.signalId} availability={operator} />
        </div>
      ) : null}
      <div className="mt-4">
        <ReviewDecisionButtons item={item} role={role} persisted={persisted} />
      </div>
    </article>
  );
}

/**
 * Review queue as a live, one-at-a-time focus. The rail lists every waiting item; choosing one
 * smooth-scrolls the focused card. Live updates come from the workspace socket, not timers.
 */
export function ReviewQueue({
  items,
  requests,
  operator,
  role,
  persisted,
}: {
  items: ReviewQueueItem[];
  requests: InformationRequestView[];
  operator: OperatorAvailability;
  role: Role;
  persisted: boolean;
}) {
  const [kind, setKind] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const focusRef = useRef<HTMLDivElement>(null);
  const skipScroll = useRef(true);

  const entries = useMemo<QueueEntry[]>(() => {
    const questions: QueueEntry[] =
      (kind === "all" || kind === "question") && severity === "all"
        ? requests.map((request) => ({ key: `question-${request.id}`, type: "question" as const, request }))
        : [];
    const queueItems: QueueEntry[] = items
      .filter((item) => (kind === "all" || kind === item.kind) && (severity === "all" || item.severity === severity))
      .map((item) => ({ key: `${item.kind}-${item.id}`, type: "item" as const, item }));
    return [...questions, ...queueItems];
  }, [items, requests, kind, severity]);

  const hash = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
  const hashed =
    hash === "information"
      ? entries.find((entry) => entry.type === "question")
      : hash
        ? entries.find((entry) => entry.type === "question" && entry.request.id === hash)
        : undefined;
  const current =
    (focusKey ? entries.find((entry) => entry.key === focusKey) : undefined) ?? hashed ?? entries[0] ?? null;
  const index = current ? entries.findIndex((entry) => entry.key === current.key) : 0;
  const upcoming = entries.slice(index + 1, index + 3);

  const focusAt = useCallback(
    (next: number) => {
      const entry = entries[next];
      if (!entry) return;
      setFocusKey(entry.key);
    },
    [entries],
  );

  useEffect(() => {
    if (skipScroll.current) {
      skipScroll.current = false;
      return;
    }
    focusRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
  }, [current?.key]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [role=dialog]") || target.isContentEditable)) return;
      if (event.key === "ArrowDown" || event.key === "j") {
        event.preventDefault();
        focusAt(Math.min(entries.length - 1, index + 1));
      }
      if (event.key === "ArrowUp" || event.key === "k") {
        event.preventDefault();
        focusAt(Math.max(0, index - 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entries.length, focusAt, index]);

  if (items.length === 0 && requests.length === 0) return null;

  return (
    <section id={requests.length > 0 ? "information" : undefined} aria-labelledby="review-queue-title" className="review-queue">
      <div className="review-queue-toolbar">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <InvestigationLiveMark />
          <h2 id="review-queue-title" className="text-sm font-semibold">
            Review queue
          </h2>
          <span className="num text-xs text-muted-foreground">
            {entries.length} waiting
          </span>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 space-y-1 text-xs text-muted-foreground">
            Kind
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger className="w-40" aria-label="Filter by kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="question">Questions</SelectItem>
                <SelectItem value="held_signal">Held signals</SelectItem>
                <SelectItem value="case">Cases</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs text-muted-foreground">
            Severity
            <Select value={severity} onValueChange={setSeverity}>
              <SelectTrigger className="w-40" aria-label="Filter by severity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
          </label>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No queue items match these filters.</p>
      ) : (
        <div className="review-queue-layout">
          <nav aria-label="Queue" className="review-queue-rail">
            <ol>
              {entries.map((entry, i) => (
                <li key={entry.key}>
                  <button
                    type="button"
                    className="review-queue-rail-item"
                    aria-current={entry.key === current?.key ? "true" : undefined}
                    onClick={() => focusAt(i)}
                  >
                    <span className="review-queue-rail-index" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] text-muted-foreground">{entryLabel(entry)}</span>
                      <span className="block truncate text-sm font-medium">{entryTitle(entry)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <div className="review-queue-stage">
            <div className="review-queue-stage-bar">
              <p className="text-xs text-muted-foreground">
                Now <span className="num text-foreground">{index + 1}</span> of <span className="num">{entries.length}</span>
              </p>
              <div className="flex gap-1">
                <Button type="button" size="sm" variant="ghost" className="rounded-full" disabled={index === 0} onClick={() => focusAt(index - 1)} aria-label="Previous queue item">
                  <ArrowUp aria-hidden="true" className="size-4" />
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  disabled={index >= entries.length - 1}
                  onClick={() => focusAt(index + 1)}
                  aria-label="Next queue item"
                >
                  Next
                  <ArrowDown aria-hidden="true" className="size-4" />
                </Button>
              </div>
            </div>

            <div ref={focusRef} className="review-queue-now">
              {current?.type === "question" ? (
                <InformationRequestCard request={current.request} role={role} persisted={persisted} plain />
              ) : current?.type === "item" ? (
                <FocusedItem item={current.item} operator={operator} role={role} persisted={persisted} />
              ) : null}
            </div>

            {upcoming.length > 0 ? (
              <div className="review-queue-upcoming">
                <p className="text-xs font-medium text-muted-foreground">Up next</p>
                <ul>
                  {upcoming.map((entry) => {
                    const nextIndex = entries.findIndex((item) => item.key === entry.key);
                    return (
                      <li key={entry.key}>
                        <button type="button" className="review-queue-peek" onClick={() => focusAt(nextIndex)}>
                          {entry.type === "question" ? (
                            <MessageCircleQuestion aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <ClipboardCheck aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                          )}
                          <span className="min-w-0 truncate">{entryTitle(entry)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

/** @deprecated Use ReviewQueue. Kept so existing imports keep working during the queue redesign. */
export function ReviewQueueTable(props: {
  items: ReviewQueueItem[];
  operator: OperatorAvailability;
  role: Role;
  persisted: boolean;
}) {
  return <ReviewQueue items={props.items} requests={[]} operator={props.operator} role={props.role} persisted={props.persisted} />;
}
