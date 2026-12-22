import { CheckCircle2, CircleAlert, Sparkles } from "lucide-react";
import { Panel } from "@/components/common/panel";
import { StatusChip } from "@/components/status/chip";
import { FAILURE_MESSAGE, type AssistantFailureCode } from "@/lib/assistant/types";
import type { AiQueryAuditRow } from "@/lib/data/assistant";
import { formatDateTime, formatDuration } from "@/lib/format";

/** Every member's Ask AI questions, for managers. Answers and looked-up records are not repeated here. */
export function AiQuestionsPanel({ rows }: { rows: AiQueryAuditRow[] }) {
  return (
    <Panel
      title="AI questions"
      icon={Sparkles}
      description="Questions members asked Ask AI, newest first (up to 50). Shows who asked, the outcome, the model and how many lookups it made."
    >
      {rows.length === 0 ? (
        <p className="text-dense text-muted-foreground">No questions yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-dense">
            <caption className="sr-only">AI questions asked in this organization</caption>
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">When</th>
                <th scope="col" className="py-2 pr-4 font-medium">Asked by</th>
                <th scope="col" className="py-2 pr-4 font-medium">Question</th>
                <th scope="col" className="py-2 pr-4 font-medium">Outcome</th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">Lookups</th>
                <th scope="col" className="py-2 text-right font-medium">Time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b align-top last:border-0">
                  <td className="py-2 pr-4 whitespace-nowrap text-muted-foreground">
                    <time dateTime={r.createdAt}>{formatDateTime(r.createdAt)}</time>
                  </td>
                  <td className="py-2 pr-4 whitespace-nowrap">{r.askedBy}</td>
                  <td className="max-w-md py-2 pr-4 break-words">{r.question}</td>
                  <td className="py-2 pr-4">
                    {r.status === "answered" ? (
                      <StatusChip tone="good" Icon={CheckCircle2} label="Answered" />
                    ) : (
                      <StatusChip
                        tone="bad"
                        Icon={CircleAlert}
                        label="Failed"
                        title={r.failure ? FAILURE_MESSAGE[r.failure as AssistantFailureCode] ?? r.failure : undefined}
                      />
                    )}
                    <div className="mt-0.5 font-mono text-xs text-muted-foreground">{r.model}</div>
                  </td>
                  <td className="py-2 pr-4 text-right font-mono tabular-nums">{r.tools}</td>
                  <td className="py-2 text-right whitespace-nowrap font-mono text-xs tabular-nums">{formatDuration(r.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
