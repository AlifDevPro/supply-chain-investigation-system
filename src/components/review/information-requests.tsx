"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { MessageCircleQuestion, PenLine, Settings2, Sparkles, Users, Webhook, type LucideIcon } from "lucide-react";
import { dismissInformationRequestAction, submitInformationAnswer } from "@/app/(workspace)/review/information-actions";
import { INFORMATION_IDLE, type InformationAnswerState } from "@/app/(workspace)/review/information-state";
import type { FeedSource } from "@/components/activity/feed";
import { LogoTile } from "@/components/integrations/logo-tile";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { canReview, type Role } from "@/lib/auth/roles";
import { formatDateTime } from "@/lib/format";
import type { InformationQuestionView, InformationRequestView, InformationSourceView, InformationSuggestion } from "@/lib/information/view";
import { cn } from "@/lib/utils";

const SOURCE_ICON: Record<Exclude<FeedSource["kind"], "provider">, LucideIcon> = {
  api: Webhook,
  manual: PenLine,
  team: Users,
  system: Settings2,
};

function SourceIcon({ source }: { source: FeedSource }) {
  const Icon = source.kind === "provider" ? null : SOURCE_ICON[source.kind];
  return (
    <span className="inline-flex items-center" title={source.name}>
      {source.kind === "provider" ? (
        <LogoTile src={source.logo} size="sm" className="size-7 rounded-lg" />
      ) : (
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-card">
          {Icon ? <Icon className="size-3.5 text-muted-foreground" /> : null}
        </span>
      )}
      <span className="sr-only">{source.name}</span>
    </span>
  );
}

const FIELD_CLASS =
  "h-11 w-full rounded-2xl border-0 bg-card px-3.5 text-sm shadow-none ring-1 ring-border transition-[box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-hidden";

function QuestionField({
  question,
  requestId,
  index,
  filled,
}: {
  question: InformationQuestionView;
  requestId: string;
  index: number;
  /** AI-read values the person chose to fill in. Still editable; nothing is saved until they submit. */
  filled: InformationSuggestion | null;
}) {
  const id = `${requestId}-${question.key}`;
  const hint = `${id}-why`;
  const number = (
    <span aria-hidden="true" className="investigation-answer-index">
      {index + 1}
    </span>
  );
  const label = (
    <label htmlFor={question.field === "confirmation" ? undefined : id} className="investigation-answer-label">
      {number}
      <span>{question.text}</span>
    </label>
  );
  const why = (
    <p id={hint} className="investigation-answer-why">
      {question.why}
    </p>
  );
  switch (question.field) {
    case "quantity":
      return (
        <div className="investigation-answer-field">
          {label}
          <div className="flex gap-2">
            <Input
              id={id}
              name="quantityValue"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              placeholder="Quantity"
              aria-describedby={hint}
              defaultValue={filled?.quantity?.value ?? undefined}
              className="h-11 min-w-0 flex-1 rounded-2xl border-0 bg-card shadow-none ring-1 ring-border"
            />
            <select name="quantityUnit" aria-label="Unit" defaultValue={filled?.quantity?.unit ?? "m"} className={`${FIELD_CLASS} w-24 shrink-0`}>
              <option value="m">m</option>
              <option value="yd">yd</option>
              <option value="kg">kg</option>
              <option value="pcs">pcs</option>
            </select>
          </div>
          {why}
        </div>
      );
    case "confirmation":
      return (
        <fieldset className="investigation-answer-field" aria-describedby={hint}>
          <legend className="investigation-answer-label">
            {number}
            <span>{question.text}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {[
              ["confirmed", "Confirmed by the supplier"],
              ["not_confirmed", "Not confirmed"],
              ["unknown", "Don't know yet"],
            ].map(([value, text]) => (
              <label key={value} className="investigation-answer-choice">
                <input type="radio" name="confirmation" value={value} className="sr-only" />
                {text}
              </label>
            ))}
          </div>
          {why}
        </fieldset>
      );
    case "note":
      return (
        <div className="investigation-answer-field">
          {label}
          <textarea id={id} name="note" maxLength={400} rows={3} aria-describedby={hint} className={`${FIELD_CLASS} h-auto min-h-24 py-3`} />
          {why}
        </div>
      );
    default:
      return (
        <div className="investigation-answer-field">
          {label}
          <Input
            id={id}
            name={question.field}
            maxLength={question.field === "supplier" ? 120 : 64}
            placeholder={question.field === "purchaseOrder" ? "e.g. PO-77410" : question.field === "material" ? "e.g. NV-4410" : "Supplier name"}
            aria-describedby={hint}
            defaultValue={(question.field === "purchaseOrder" ? filled?.purchaseOrder : question.field === "material" ? filled?.material : null) ?? undefined}
            autoComplete="off"
            className="h-11 rounded-2xl border-0 bg-card shadow-none ring-1 ring-border"
          />
          {why}
        </div>
      );
  }
}

/** The message a question is about: where it came from and the stored excerpt. */
function ReceivedMessage({
  message,
  compact = false,
}: {
  message: InformationSourceView;
  compact?: boolean;
}) {
  return (
    <figure className="investigation-question-message">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <SourceIcon source={message.source} />
        <span>
          {message.kind ? `${message.kind} · ` : ""}
          <time dateTime={message.receivedAt}>{formatDateTime(message.receivedAt)}</time>
        </span>
      </figcaption>
      <p className="text-sm font-medium leading-6">{message.label}</p>
      {message.excerpt ? (
        <blockquote className={cn("text-sm leading-6 text-muted-foreground whitespace-pre-line", compact && "line-clamp-4")}>{message.excerpt}</blockquote>
      ) : (
        <p className="text-xs text-muted-foreground">No excerpt was stored for this message.</p>
      )}
    </figure>
  );
}

/** What the AI extraction read from the message, each value with the words it came from. */
function SuggestionBox({ suggestion, onFill, filled }: { suggestion: InformationSuggestion; onFill?: () => void; filled?: boolean }) {
  return (
    <div className="investigation-answer-suggest">
      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        <Sparkles aria-hidden="true" className="size-3.5 text-spark" />
        AI read these details from the message. Check them before you use them.
      </p>
      <ul className="space-y-1 text-sm leading-6">
        {suggestion.quotes.map((q) => (
          <li key={q.label}>
            <span className="text-muted-foreground">{q.label}:</span> <span className="font-medium">{q.value}</span>{" "}
            <span className="text-xs text-muted-foreground">from “{q.quote}”</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">Read by {suggestion.by}. Not verified.</span>
        {onFill ? (
          <Button type="button" size="sm" variant="outline" onClick={onFill} disabled={filled} className="rounded-full">
            {filled ? "Filled in, edit as needed" : "Fill in these details"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Result({ state }: { state: Extract<InformationAnswerState, { status: "done" }> }) {
  return (
    <div role="status" className="space-y-3 rounded-2xl bg-card p-4 text-sm leading-6">
      <p>{state.message}</p>
      {state.caseId ? (
        <Button asChild size="sm" variant="outline" className="rounded-full">
          <Link href={`/investigations/${state.caseId}`}>Open investigation</Link>
        </Button>
      ) : null}
      {!state.caseId ? <p className="text-xs text-muted-foreground">The new or updated case will appear when processing finishes.</p> : null}
    </div>
  );
}

function AnswerForm({ request, includeMessage = true }: { request: InformationRequestView; includeMessage?: boolean }) {
  const [state, action, pending] = useActionState(submitInformationAnswer, INFORMATION_IDLE);
  const noteId = useId();
  const [filled, setFilled] = useState(false);
  const asksNote = request.questions.some((q) => q.field === "note");
  const fillable = request.suggestion && request.questions.some((q) => (q.field === "purchaseOrder" && request.suggestion!.purchaseOrder) || (q.field === "material" && request.suggestion!.material) || (q.field === "quantity" && request.suggestion!.quantity));
  if (state.status === "done") return <Result state={state} />;
  return (
    <form key={filled ? "filled" : "empty"} action={action} className="investigation-answer-form">
      {includeMessage && request.message ? <ReceivedMessage message={request.message} compact /> : null}
      {request.suggestion ? <SuggestionBox suggestion={request.suggestion} onFill={fillable ? () => setFilled(true) : undefined} filled={filled} /> : null}
      <input type="hidden" name="requestId" value={request.id} />
      {request.questions.map((q, i) => (
        <QuestionField key={q.key} question={q} requestId={request.id} index={i} filled={filled ? request.suggestion : null} />
      ))}
      {asksNote ? null : (
        <div className="investigation-answer-field">
          <label htmlFor={noteId} className="investigation-answer-label">
            <span>
              Anything else? <span className="font-normal text-muted-foreground">(optional)</span>
            </span>
          </label>
          <textarea id={noteId} name="note" maxLength={400} rows={2} className={`${FIELD_CLASS} h-auto min-h-20 py-3`} />
        </div>
      )}
      <div aria-live="polite" className="text-xs">
        {state.status === "error" ? <p className="text-status-conflicted">{state.message}</p> : null}
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pending} className="h-10 rounded-full px-5">
          {pending ? "Saving answer…" : "Save answer"}
        </Button>
      </div>
      {pending ? <p role="status" className="text-right text-xs text-muted-foreground">Your answer is being saved. Investigation work will continue after the save.</p> : null}
    </form>
  );
}

function AnswerDialog({ request }: { request: InformationRequestView }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" className="h-9 rounded-full px-4">
          Answer
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto rounded-3xl p-6">
        <DialogHeader>
          <DialogTitle>Help us understand this message</DialogTitle>
          <DialogDescription>
            Fill in what you know and leave the rest blank. Your answer is saved as a team report, not as verified fact. The investigation continues in the background after the save.
          </DialogDescription>
        </DialogHeader>
        <AnswerForm request={request} />
      </DialogContent>
    </Dialog>
  );
}

function DismissDialog({ request }: { request: InformationRequestView }) {
  const [state, action, pending] = useActionState(dismissInformationRequestAction, INFORMATION_IDLE);
  const reasonId = useId();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" className="h-9 rounded-full px-4">
          Not supply-related
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md rounded-3xl">
        <DialogHeader>
          <DialogTitle>Mark as not supply-related?</DialogTitle>
          <DialogDescription>
            The message leaves the queue and no investigation is opened. Your decision is recorded with your name in the audit trail.
          </DialogDescription>
        </DialogHeader>
        {state.status === "done" ? (
          <Result state={state} />
        ) : (
          <form action={action} className="space-y-4">
            <input type="hidden" name="requestId" value={request.id} />
            <div className="space-y-1.5">
              <label htmlFor={reasonId} className="block text-sm font-medium">
                Why? <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <textarea id={reasonId} name="note" maxLength={400} rows={2} placeholder="e.g. Newsletter from a supplier" className={`${FIELD_CLASS} h-auto py-2.5`} />
            </div>
            <div aria-live="polite" className="text-xs">
              {state.status === "error" ? <p className="text-status-conflicted">{state.message}</p> : null}
            </div>
            <DialogFooter>
              <Button type="submit" variant="outline" disabled={pending} className="rounded-full">
                {pending ? "Saving…" : "Mark not supply-related"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One open question: the message it is about, what we need to know, and how to answer. */
export function InformationRequestCard({
  request,
  role,
  persisted,
  showCaseLink = true,
  plain = false,
}: {
  request: InformationRequestView;
  role: Role;
  persisted: boolean;
  showCaseLink?: boolean;
  /** Investigation page: fluid panel with the answer form opening in place. */
  plain?: boolean;
}) {
  const allowed = persisted && canReview(role);
  const [answering, setAnswering] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = `${request.id}-answer`;

  useEffect(() => {
    if (!answering) return;
    const first = panelRef.current?.querySelector<HTMLElement>("input:not([type=hidden]):not(.sr-only), textarea, select");
    first?.focus();
  }, [answering]);

  return (
    <article
      id={request.id}
      aria-labelledby={`${request.id}-title`}
      className={plain ? "investigation-question" : "investigation-question investigation-question-card"}
    >
      <div className="investigation-question-head">
        <span className="investigation-question-mark" aria-hidden="true">
          <MessageCircleQuestion className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-foreground">Needs your answer</p>
          <h3 id={`${request.id}-title`} className="mt-1 text-[1.05rem] font-semibold tracking-tight">
            {request.title}
          </h3>
        </div>
        {plain && allowed ? (
          <Button
            type="button"
            size="sm"
            variant={answering ? "ghost" : "default"}
            className="h-9 shrink-0 rounded-full px-4"
            aria-expanded={answering}
            aria-controls={panelId}
            onClick={() => setAnswering((v) => !v)}
          >
            {answering ? "Close" : "Answer"}
          </Button>
        ) : null}
      </div>
      {request.message ? <ReceivedMessage message={request.message} compact /> : null}
      {plain && answering ? null : (
        <ol className="investigation-question-list">
          {request.questions.map((q, i) => (
            <li key={q.key}>
              <span className="investigation-question-index" aria-hidden="true">
                {i + 1}
              </span>
              <span>{q.text}</span>
            </li>
          ))}
        </ol>
      )}
      {plain && answering ? (
        <div id={panelId} ref={panelRef} className="investigation-answer-panel">
          <p className="text-sm font-semibold tracking-tight">Help us understand this message</p>
          <p className="text-sm leading-6 text-muted-foreground">
            Fill in what you know and leave the rest blank. Your answer is saved as a team report, not as verified fact. The investigation continues in the background after the save.
          </p>
          <AnswerForm request={request} includeMessage={false} />
        </div>
      ) : null}
      <div className="investigation-question-actions">
        {allowed && !plain ? <AnswerDialog request={request} /> : null}
        {allowed && request.dismissable ? <DismissDialog request={request} /> : null}
        {showCaseLink && request.caseId ? (
          <Button asChild size="sm" variant="ghost" className="h-9 rounded-full">
            <Link href={`/investigations/${request.caseId}`}>Open investigation</Link>
          </Button>
        ) : null}
        {!allowed ? (
          <p className="text-xs text-muted-foreground">{persisted ? "Your role cannot answer questions." : "Fixture records cannot be answered."}</p>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Questions the platform could not answer from its records. Shown to the team only; nothing is sent to suppliers.
 */
export function InformationRequests({ requests, role, persisted }: { requests: InformationRequestView[]; role: Role; persisted: boolean }) {
  if (requests.length === 0) return null;
  return (
    <section id="information" aria-labelledby="information-title" className="scroll-mt-20 space-y-4">
      <div>
        <h2 id="information-title" className="text-base font-semibold">
          Questions for your team <span className="num font-normal text-muted-foreground">({requests.length})</span>
        </h2>
        <p className="text-dense text-muted-foreground">
          We could not understand or verify these messages from your records. Answer what you know, or mark a message as not supply-related.
        </p>
      </div>
      <ul className="grid gap-3 xl:grid-cols-2" aria-label="Information requests">
        {requests.map((r) => (
          <li key={r.id} className="flex">
            <InformationRequestCard request={r} role={role} persisted={persisted} />
          </li>
        ))}
      </ul>
    </section>
  );
}
