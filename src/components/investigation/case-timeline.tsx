import { EventStatus } from "@/components/status/event-status";
import { sortEventsOldestFirst } from "@/lib/derive";
import { eventActionLabel } from "@/lib/derive/audit";
import type { InvestigationEvent } from "@/lib/domain";
import { formatDateTime } from "@/lib/format";

/** Recorded events for this case in time order, in plain words. */
export function CaseTimeline({ events, limit }: { events: InvestigationEvent[]; limit?: number }) {
  if (events.length === 0) {
    return <p className="text-dense text-muted-foreground">No events are recorded for this case.</p>;
  }
  const ordered = sortEventsOldestFirst(events);
  const shown = limit && ordered.length > limit ? ordered.slice(-limit) : ordered;
  return (
    <ol aria-label="Recorded events" className="investigation-list">
      {shown.map((e) => (
        <li key={e.id} className="flex items-start justify-between gap-3 py-1.5 text-sm leading-6">
          <div className="min-w-0">
            <div className="font-medium text-foreground">{eventActionLabel(e)}</div>
            <time dateTime={e.occurredAt} className="text-xs leading-5 text-muted-foreground">
              {formatDateTime(e.occurredAt)}
            </time>
          </div>
          <EventStatus status={e.status} className="shrink-0 text-xs" />
        </li>
      ))}
    </ol>
  );
}
