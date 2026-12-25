import Link from "next/link";
import {
  AlertTriangle,
  CornerDownRight,
  Database,
  Factory,
  FileText,
  Package,
  Radio,
  Search,
  Sparkles,
  Truck,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import { FAILURE_MESSAGE, toolLabel, type AssistantQueryView, type SourceKind, type SourceRef } from "@/lib/assistant/types";
import { formatDateTime, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AnswerChart } from "./answer-chart";
import { DatasetTable } from "./dataset-table";

const SOURCE_ICON: Record<SourceKind, LucideIcon> = {
  case: Search,
  signal: Radio,
  purchase_order: FileText,
  shipment: Truck,
  material: Package,
  inventory: Warehouse,
  production_order: Factory,
  aggregate: Database,
};

function Tag({ Icon, children, className }: { Icon?: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border bg-background/70 px-2 py-0.5 text-xs text-muted-foreground", className)}>
      {Icon ? <Icon aria-hidden="true" className="size-3" /> : null}
      {children}
    </span>
  );
}

function SourceChip({ source }: { source: SourceRef }) {
  const Icon = SOURCE_ICON[source.kind];
  const body = (
    <>
      <Icon aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
      <span className="truncate">{source.label}</span>
    </>
  );
  const cls = "inline-flex max-w-full items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs";
  return source.href ? (
    <Link href={source.href} className={cn(cls, "hover:border-primary/40 hover:bg-primary-subtle focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none")}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/**
 * The body of one answer: prose, then chart, table, notes, sources and follow-ups. Every figure comes from a server
 * tool dataset; every source chip was checked against tool output. The `card` variant (history, audit) also shows
 * provenance tags and what was looked up; the `chat` variant keeps only the source links to check by hand.
 * `answerText` replaces the prose while it is being revealed; `showExtras=false` hides everything after it.
 */
export function AnswerBody({
  view,
  variant = "card",
  followUpForm,
  onFollowUp,
  pending = false,
  answerText,
  showExtras = true,
  className,
}: {
  view: AssistantQueryView;
  variant?: "card" | "chat";
  followUpForm?: string;
  onFollowUp?: (question: string) => void;
  pending?: boolean;
  answerText?: string;
  showExtras?: boolean;
  className?: string;
}) {
  const result = view.result;
  if (!result) {
    return (
      <div role="alert" className={cn("flex items-start gap-2 text-dense text-muted-foreground", className)}>
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-conflicted" />
        <p>
          {view.failure ? FAILURE_MESSAGE[view.failure] : FAILURE_MESSAGE.invalid_output} Nothing was shown from this attempt.
        </p>
      </div>
    );
  }
  const chartData = result.chart ? result.datasets.find((d) => d.id === result.chart?.datasetId) : undefined;
  const table = result.tableId ? result.datasets.find((d) => d.id === result.tableId) : undefined;
  const sources = result.citations.filter((c) => c.kind !== "aggregate");
  const chat = variant === "chat";
  const prose = (
    <p className={cn("leading-7 whitespace-pre-line text-foreground", chat ? "text-[15px]" : "text-sm")}>{answerText ?? result.answer}</p>
  );
  if (!showExtras) return <div className={className}>{prose}</div>;
  const canFollowUp = Boolean(followUpForm || onFollowUp) && result.followUps.length > 0;
  return (
    <div className={cn("space-y-4", className)}>
      {chat ? null : (
        <div className="flex flex-wrap gap-1.5">
          <Tag Icon={Sparkles}>AI-written</Tag>
          {result.datasets.length > 0 ? <Tag Icon={Database}>Figures from records</Tag> : null}
          <Tag>{formatDuration(view.durationMs)}</Tag>
          <Tag className="font-mono">{view.model}</Tag>
        </div>
      )}
      {prose}

      {chartData && result.chart ? <AnswerChart dataset={chartData} spec={result.chart} /> : null}
      {table ? <DatasetTable dataset={table} /> : null}

      {result.notes.length > 0 ? (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {result.notes.map((n) => (
            <li key={n} className="flex items-start gap-1.5">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-3 shrink-0 text-status-stale" />
              {n}
            </li>
          ))}
        </ul>
      ) : null}

      {sources.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{chat ? "Sources · open to check" : "Sources"}</p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Sources">
            {sources.map((s) => (
              <li key={`${s.kind}-${s.id}`} className="min-w-0">
                <SourceChip source={s} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {chat ? null : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span>Looked up:</span>
          {view.toolNames.length === 0 ? <span>nothing</span> : null}
          {[...new Set(view.toolNames)].map((t) => (
            <Tag key={t} Icon={Database}>
              {toolLabel(t)}
            </Tag>
          ))}
        </div>
      )}

      {canFollowUp ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Follow-up questions">
          {result.followUps.map((f) => (
            <li key={f}>
              <button
                type={onFollowUp ? "button" : "submit"}
                onClick={onFollowUp ? () => onFollowUp(f) : undefined}
                form={onFollowUp ? undefined : followUpForm}
                name={onFollowUp ? undefined : "followUp"}
                value={onFollowUp ? undefined : f}
                formNoValidate
                disabled={pending}
                className="inline-flex items-center gap-1 rounded-full border bg-background px-3 py-1.5 text-xs text-foreground hover:border-primary/40 hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
              >
                <CornerDownRight aria-hidden="true" className="size-3 text-spark" />
                {f}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** One answered (or failed) question as a card, with the question as its heading. Used for read-only history. */
export function AnswerCard({
  view,
  followUpForm,
  pending = false,
  headingLevel = 2,
}: {
  view: AssistantQueryView;
  /** Id of the ask form; follow-ups submit it. Omitted for read-only history. */
  followUpForm?: string;
  pending?: boolean;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <article aria-labelledby={`q-${view.id}`} className="min-w-0 rounded-2xl bg-card shadow-float">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 px-5 py-3.5">
        <Heading id={`q-${view.id}`} className="flex min-w-0 items-start gap-2 text-dense font-medium text-foreground">
          <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          <span className="min-w-0 break-words">{view.question}</span>
        </Heading>
        <p className="text-xs text-muted-foreground">
          <time dateTime={view.createdAt}>{formatDateTime(view.createdAt)}</time>
        </p>
      </header>
      <AnswerBody view={view} followUpForm={followUpForm} pending={pending} className="p-5" />
    </article>
  );
}
