"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { ArrowUp, Loader2, Lock, Settings, Sparkles } from "lucide-react";
import { askAction, type AskState } from "@/app/(workspace)/assistant/actions";
import { Button } from "@/components/ui/button";
import { FAILURE_MESSAGE, MAX_QUESTION_CHARS, type AssistantQueryView } from "@/lib/assistant/types";
import type { AiStatus } from "@/lib/assistant/types";
import { formatDateTime } from "@/lib/format";
import { AnswerCard } from "./answer-card";

export const ASK_FORM_ID = "ask-ai-form";

const SUGGESTIONS = [
  "How many open investigations are there by severity?",
  "Which cases are waiting for review?",
  "Show recent signals by triage outcome",
  "Which investigations are critical right now?",
];

function failureText(state: Extract<AskState, { status: "failed" }>): string {
  return state.failure === "signed_out" ? "Your session ended. Sign in again." : FAILURE_MESSAGE[state.failure];
}

function Unavailable({ status, canManage }: { status: AiStatus; canManage: boolean }) {
  const notConfigured = !status.configured;
  return (
    <div role="note" className="mx-auto flex max-w-2xl items-start gap-3 rounded-xl border border-dashed bg-card/70 p-4 text-dense">
      <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="space-y-1.5">
        <p className="font-medium text-foreground">{notConfigured ? "AI isn't configured on this server" : "AI is off for your organization"}</p>
        <p className="text-muted-foreground">
          {notConfigured
            ? "An administrator sets OPENAI_API_KEY and OPENAI_MODEL in the server environment."
            : canManage
              ? "Turning it on lets questions, and the records the assistant looks up, be sent to OpenAI."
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

/** Ask AI: prompt, real pending state, the latest answer and the member's own history. */
export function AssistantWorkspace({
  status,
  canManage,
  history,
  initialQuestion,
}: {
  status: AiStatus;
  canManage: boolean;
  history: AssistantQueryView[];
  /** From `?q=` (the header prompt). Submitted once on arrival. */
  initialQuestion: string | null;
}) {
  const [state, action, pending] = useActionState<AskState, FormData>(askAction, { status: "idle" });
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const submittedRef = useRef<string | null>(null);
  const ready = status.configured && status.enabled;

  useEffect(() => {
    if (!initialQuestion) {
      submittedRef.current = null;
      return;
    }
    if (!ready || submittedRef.current === initialQuestion || !formRef.current || !inputRef.current) return;
    submittedRef.current = initialQuestion;
    inputRef.current.value = initialQuestion;
    formRef.current.requestSubmit();
    window.history.replaceState(null, "", "/assistant");
  }, [initialQuestion, ready]);

  const current = state.status === "done" ? state.view : null;
  const earlier = history.filter((h) => h.id !== current?.id);

  return (
    <div className="space-y-8">
      <section aria-labelledby="ask-title" className="relative overflow-hidden rounded-[28px] bg-card px-5 pt-10 pb-8 shadow-float md:px-10 md:pt-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,var(--primary-subtle),transparent_60%)]"
        />
        <div className="relative mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles aria-hidden="true" className="size-3.5 text-primary" />
            Investigation AI
          </p>
          <h2 id="ask-title" className="mt-2 font-serif text-2xl leading-tight font-semibold tracking-tight md:text-3xl">
            Ask about your operations
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-dense text-muted-foreground">
            Answers are written by AI from read-only lookups of your organization&apos;s records. Figures come from the records.
          </p>
        </div>

        <div className="relative mx-auto mt-7 max-w-2xl space-y-4">
          {ready ? null : <Unavailable status={status} canManage={canManage} />}
          <form id={ASK_FORM_ID} ref={formRef} action={action} aria-describedby="ask-hint">
            <label htmlFor="ask-input" className="sr-only">
              Question
            </label>
            <div className="flex items-start gap-2.5 rounded-xl border border-border-strong bg-card px-4 py-3 shadow-[0_0_0_4px_var(--primary-subtle)] focus-within:border-primary/60">
              <Sparkles aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
              <textarea
                id="ask-input"
                ref={inputRef}
                name="question"
                rows={2}
                required
                minLength={3}
                maxLength={MAX_QUESTION_CHARS}
                disabled={!ready}
                defaultValue={state.status === "failed" ? state.question : ""}
                placeholder="e.g. Which investigations are waiting for review?"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (!pending) e.currentTarget.form?.requestSubmit();
                  }
                }}
                className="min-h-12 flex-1 resize-none bg-transparent text-sm leading-6 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
              />
              <Button type="submit" size="icon-sm" disabled={!ready || pending} aria-label="Ask">
                {pending ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <ArrowUp aria-hidden="true" />}
              </Button>
            </div>
            <p id="ask-hint" className="mt-1.5 text-right text-xs text-muted-foreground">
              Enter to ask · Shift+Enter for a new line
            </p>
          </form>

          {ready && !current && !pending ? (
            <ul className="flex flex-wrap justify-center gap-1.5" aria-label="Suggested questions">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    type="submit"
                    form={ASK_FORM_ID}
                    name="followUp"
                    value={s}
                    formNoValidate
                    className="rounded-full border bg-background/80 px-3 py-1 text-xs text-foreground hover:border-primary/40 hover:bg-primary-subtle focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div aria-live="polite" className="flex min-h-7 justify-center">
            {pending ? (
              <span role="status" className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
                <Loader2 aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
                Looking up records and writing an answer…
              </span>
            ) : state.status === "failed" ? (
              <p role="alert" className="text-dense text-status-conflicted">
                {failureText(state)}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {current ? <AnswerCard view={current} followUpForm={ready ? ASK_FORM_ID : undefined} pending={pending} /> : null}

      <section aria-labelledby="history-title" className="space-y-3">
        <h2 id="history-title" className="text-base font-semibold text-foreground">
          Your earlier questions
          <span className="ml-2 text-dense font-normal text-muted-foreground">{earlier.length}</span>
        </h2>
        {earlier.length === 0 ? (
          <p className="text-dense text-muted-foreground">None yet. Only you can see your questions; managers can review them in Audit.</p>
        ) : (
          <ul className="space-y-2">
            {earlier.map((h) => (
              <li key={h.id}>
                <details className="group rounded-xl border bg-card">
                  <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 text-dense focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                    <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate">{h.question}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{h.status === "answered" ? "Answered" : "Failed"}</span>
                    <time dateTime={h.createdAt} className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                      {formatDateTime(h.createdAt)}
                    </time>
                  </summary>
                  <div className="border-t p-3">
                    <AnswerCard view={h} headingLevel={3} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
