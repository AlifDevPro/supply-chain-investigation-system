"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Check, ClipboardCheck, Copy, History, Lock, Radio, Settings, Siren, SquarePen, type LucideIcon } from "lucide-react";
import { LogoMark } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { parseAskEvent, type AskStreamEvent } from "@/lib/assistant/stream-protocol";
import { FAILURE_MESSAGE, toolLabel, type AssistantQueryView } from "@/lib/assistant/types";
import type { AiStatus } from "@/lib/assistant/types";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AnswerBody } from "./answer-card";
import { ChatComposer } from "./chat-composer";

const ASK_ENDPOINT = "/api/assistant/ask";

const SUGGESTIONS: Array<{ Icon: LucideIcon; title: string; question: string }> = [
  { Icon: BarChart3, title: "Open investigations", question: "How many open investigations are there by severity?" },
  { Icon: ClipboardCheck, title: "Review queue", question: "Which cases are waiting for review?" },
  { Icon: Radio, title: "Recent signals", question: "Show recent signals by triage outcome" },
  { Icon: Siren, title: "Critical cases", question: "Which investigations are critical right now?" },
];

/** One exchange in the visible conversation: a stored answer, or a failed attempt that was never stored. */
type Turn = { key: string; question: string; view: AssistantQueryView | null; failure: string | null; fresh: boolean };

type Asking = { question: string; steps: string[] };

function failureText(event: AskStreamEvent | null): string {
  if (!event || event.type !== "failed") return "The answer could not be loaded. Try again.";
  return event.failure === "signed_out" ? "Your session ended. Sign in again." : FAILURE_MESSAGE[event.failure];
}

function stepText(tool: string | undefined): string {
  if (!tool) return "Thinking…";
  const label = toolLabel(tool);
  return `Checking ${label.charAt(0).toLowerCase()}${label.slice(1)}…`;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Reveals an answer the server has already validated, a few words at a time. The answer is checked as a whole
 * before it is shown, so this is presentation only; reduced-motion users get it at once.
 */
function useReveal(text: string, enabled: boolean) {
  const tokens = useMemo(() => text.split(/(\s+)/), [text]);
  const [count, setCount] = useState(() => (enabled && !prefersReducedMotion() ? 0 : Number.POSITIVE_INFINITY));
  const step = Math.max(3, Math.ceil(tokens.length / 90));
  useEffect(() => {
    if (count >= tokens.length) return;
    const id = setTimeout(() => setCount((c) => c + step), 24);
    return () => clearTimeout(id);
  }, [count, tokens.length, step]);
  const done = count >= tokens.length;
  return { text: done ? text : tokens.slice(0, count).join(""), done };
}

function Unavailable({ status, canManage }: { status: AiStatus; canManage: boolean }) {
  const notConfigured = !status.configured;
  return (
    <div role="note" className="flex items-start gap-3 rounded-2xl border border-dashed bg-card/70 p-4 text-left text-dense">
      <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="space-y-1.5">
        <p className="font-medium text-foreground">{notConfigured ? "AI isn't configured on this server" : "AI is off for your organization"}</p>
        <p className="text-muted-foreground">
          {notConfigured
            ? "An administrator sets AI_PROVIDER=openai or AI_PROVIDER=ollama in the server environment."
            : canManage
              ? status.remote
                ? "Turning it on lets questions, and the records the assistant looks up, be sent to OpenAI."
                : "Turning it on lets the local model on this server answer questions from your records."
              : "A manager can turn it on in Settings."}
        </p>
        {!notConfigured && canManage ? (
          <Button asChild size="sm" variant="outline">
            <Link href="/settings?tab=organization">
              <Settings aria-hidden="true" />
              Open AI settings
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AssistantAvatar({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center", className)}>
      <LogoMark className="size-7" />
    </span>
  );
}

function CopyAnswer({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked by the browser; nothing to report beyond the unchanged icon.
        }
      }}
      aria-label={copied ? "Copied" : "Copy answer"}
      title={copied ? "Copied" : "Copy answer"}
      className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {copied ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
    </button>
  );
}

function UserBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-3xl bg-muted px-5 py-2.5 text-[15px] leading-6 break-words whitespace-pre-wrap text-foreground">{children}</p>
    </div>
  );
}

function AnswerTurn({ view, fresh, onFollowUp, busy }: { view: AssistantQueryView; fresh: boolean; onFollowUp?: (q: string) => void; busy: boolean }) {
  const reveal = useReveal(view.result?.answer ?? "", fresh && view.result !== null);
  return (
    <div aria-busy={!reveal.done} className="min-w-0 flex-1 pt-1">
      <AnswerBody
        view={view}
        variant="chat"
        answerText={reveal.text}
        showExtras={reveal.done}
        onFollowUp={onFollowUp}
        pending={busy}
      />
      {view.result && reveal.done ? (
        <div className="mt-2 -ml-1.5 flex items-center gap-1">
          <CopyAnswer text={view.result.answer} />
          <time dateTime={view.createdAt} className="text-xs text-muted-foreground">
            {formatDateTime(view.createdAt)}
          </time>
        </div>
      ) : null}
    </div>
  );
}

function TurnView({ turn, onFollowUp, busy }: { turn: Turn; onFollowUp?: (q: string) => void; busy: boolean }) {
  return (
    <li className="space-y-5" aria-label={`Question: ${turn.question}`}>
      <UserBubble>{turn.question}</UserBubble>
      <div className="flex gap-3">
        <AssistantAvatar />
        {turn.view ? (
          <AnswerTurn view={turn.view} fresh={turn.fresh} onFollowUp={onFollowUp} busy={busy} />
        ) : (
          <p role="alert" className="min-w-0 flex-1 pt-1.5 text-dense text-status-conflicted">
            {turn.failure}
          </p>
        )}
      </div>
    </li>
  );
}

function HistoryList({
  history,
  activeId,
  onSelect,
  onNew,
}: {
  history: AssistantQueryView[];
  activeId: string | null;
  onSelect: (view: AssistantQueryView) => void;
  onNew: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="p-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-foreground hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <SquarePen aria-hidden="true" className="size-4" />
          New chat
        </button>
      </div>
      <h2 id="history-title" className="px-6 pt-2 pb-1 text-xs font-medium text-muted-foreground">
        Recent questions
      </h2>
      {history.length === 0 ? (
        <p className="px-6 py-2 text-xs text-muted-foreground">None yet. Only you can see your questions; managers can review them in Audit.</p>
      ) : (
        <ul aria-labelledby="history-title" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
          {history.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => onSelect(h)}
                aria-current={h.id === activeId ? "true" : undefined}
                title={h.question}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-dense text-foreground hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                  h.id === activeId && "bg-muted font-medium",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{h.question}</span>
                {h.status === "answered" ? null : <span className="shrink-0 text-[11px] text-status-conflicted">Failed</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Reads the newline-delimited stream from the ask endpoint, reporting each tool step as it arrives. */
async function readAskStream(response: Response, onStep: (tool: string) => void): Promise<AskStreamEvent | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let outcome: AskStreamEvent | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const event = parseAskEvent(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      if (event?.type === "step") onStep(event.tool);
      else if (event) outcome = event;
      newline = buffer.indexOf("\n");
    }
    if (done) break;
  }
  return outcome ?? parseAskEvent(buffer);
}

/**
 * Ask AI as a chat: earlier questions on the left, the conversation in the middle, the prompt pinned at the bottom.
 * The question appears as soon as it is sent; real lookup steps stream in while the server works, then the
 * validated answer is revealed. Every answer is stored server-side.
 */
export function AssistantWorkspace({
  status,
  canManage,
  history,
  initialQuestion,
}: {
  status: AiStatus;
  canManage: boolean;
  history: AssistantQueryView[];
  /** From `?q=` (the floating Ask AI panel). Sent once on arrival. */
  initialQuestion: string | null;
}) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [draft, setDraft] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const submittedRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const ready = status.configured && status.enabled;

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (question.length < 3 || busyRef.current) return;
      busyRef.current = true;
      const controller = new AbortController();
      abortRef.current = controller;
      setDraft("");
      setAsking({ question, steps: [] });
      let outcome: AskStreamEvent | null = null;
      try {
        const response = await fetch(ASK_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question }),
          signal: controller.signal,
        });
        if (response.ok) {
          outcome = await readAskStream(response, (tool) => setAsking((a) => (a ? { ...a, steps: [...a.steps, tool] } : a)));
        }
      } catch {
        outcome = null;
      } finally {
        busyRef.current = false;
        if (abortRef.current === controller) abortRef.current = null;
      }
      if (controller.signal.aborted) return;
      setAsking(null);
      if (outcome?.type === "done") {
        const view = outcome.view;
        setTurns((t) => [...t.filter((x) => x.view?.id !== view.id), { key: view.id, question: view.question, view, failure: null, fresh: true }]);
        router.refresh();
      } else {
        setTurns((t) => [...t, { key: `failed-${Date.now()}`, question, view: null, failure: failureText(outcome), fresh: false }]);
        setDraft(question);
      }
    },
    [router],
  );

  useEffect(() => {
    if (!initialQuestion) {
      submittedRef.current = null;
      return;
    }
    if (!ready || submittedRef.current === initialQuestion) return;
    submittedRef.current = initialQuestion;
    window.history.replaceState(null, "", "/assistant");
    const id = setTimeout(() => void ask(initialQuestion), 0);
    return () => clearTimeout(id);
  }, [initialQuestion, ready, ask]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [turns.length, asking]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const empty = turns.length === 0 && !asking;
  const busy = asking !== null;
  const activeId = turns.length === 1 ? (turns[0]?.view?.id ?? null) : null;

  const select = (view: AssistantQueryView) => {
    abortRef.current?.abort();
    setAsking(null);
    setTurns([{ key: view.id, question: view.question, view, failure: null, fresh: false }]);
    setHistoryOpen(false);
  };
  const newChat = () => {
    abortRef.current?.abort();
    setAsking(null);
    setTurns([]);
    setDraft("");
    setHistoryOpen(false);
  };

  const composer = (
    <form
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        void ask(draft);
      }}
    >
      <ChatComposer
        id="ask-input"
        value={draft}
        onChange={setDraft}
        disabled={!ready}
        pending={busy}
        placeholder={ready ? "Ask anything about your operations" : "Ask AI is unavailable"}
      />
    </form>
  );

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] min-h-[32rem] sm:-mx-8 sm:-my-8">
      <aside aria-label="Chat history" className="hidden w-64 shrink-0 border-r border-border/60 bg-muted/30 lg:block">
        <HistoryList history={history} activeId={activeId} onSelect={select} onNew={newChat} />
      </aside>

      <section aria-label="Conversation" className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-1 px-3">
          <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Chat history">
                <History aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Chat history</SheetTitle>
                <SheetDescription>Your earlier questions</SheetDescription>
              </SheetHeader>
              <HistoryList history={history} activeId={activeId} onSelect={select} onNew={newChat} />
            </SheetContent>
          </Sheet>
          {!empty ? (
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="New chat" title="New chat" onClick={newChat}>
              <SquarePen aria-hidden="true" />
            </Button>
          ) : null}
        </div>

        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-10">
            <div className="w-full max-w-3xl space-y-6">
              <div className="flex flex-col items-center gap-3">
                <LogoMark className="size-10" />
                <h2 className="text-center text-2xl font-semibold tracking-tight text-foreground md:text-[28px]">What can I help with?</h2>
              </div>
              {ready ? null : <Unavailable status={status} canManage={canManage} />}
              {composer}
              {ready ? (
                <ul className="grid gap-2 sm:grid-cols-2" aria-label="Suggested questions">
                  {SUGGESTIONS.map(({ Icon, title, question }) => (
                    <li key={question}>
                      <button
                        type="button"
                        onClick={() => void ask(question)}
                        className="flex w-full items-start gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3 text-left hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0">
                          <span className="block text-dense font-medium text-foreground">{title}</span>
                          <span className="block text-xs text-muted-foreground">{question}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-center text-xs text-muted-foreground">
                Answers come from read-only lookups of your organization&apos;s records, with links to check each source.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4">
              <ol className="mx-auto w-full max-w-3xl space-y-10 py-6" aria-label="Conversation">
                {turns.map((t, i) => (
                  <TurnView key={t.key} turn={t} busy={busy} onFollowUp={ready && i === turns.length - 1 ? (q) => void ask(q) : undefined} />
                ))}
                {asking ? (
                  <li className="space-y-5" aria-label={`Question: ${asking.question}`}>
                    <UserBubble>{asking.question}</UserBubble>
                    <div className="flex gap-3">
                      <AssistantAvatar />
                      <p role="status" className="flex items-center gap-2 pt-1.5 text-dense text-muted-foreground">
                        <span aria-hidden="true" className="flex gap-1">
                          <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none" />
                          <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:150ms] motion-reduce:animate-none" />
                          <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:300ms] motion-reduce:animate-none" />
                        </span>
                        {stepText(asking.steps.at(-1))}
                      </p>
                    </div>
                  </li>
                ) : null}
              </ol>
              <div ref={endRef} />
            </div>
            <div className="shrink-0 px-4 pb-3">
              <div className="mx-auto w-full max-w-3xl">
                {composer}
                <p className="mt-2 text-center text-xs text-muted-foreground">AI can make mistakes. Open the sources to check the figures.</p>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
