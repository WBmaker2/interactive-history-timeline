import type { TimelineEvent, ViewMode } from "../types";
import { TimelineCard } from "./TimelineCard";

type TimelineProps = {
  events: TimelineEvent[];
  selectedEventId: string;
  viewMode: ViewMode;
  onSelectEvent: (eventId: string) => void;
};

export function Timeline({ events, selectedEventId, viewMode, onSelectEvent }: TimelineProps) {
  return (
    <section className="timeline-panel" aria-labelledby="timeline-heading">
      <div className="panel-heading">
        <p className="eyebrow">조선 전기 흐름</p>
        <h2 id="timeline-heading">역사 연표</h2>
      </div>
      <ol className="timeline-list" aria-label="역사 연표" data-view-mode={viewMode}>
        {events.map((event) => (
          <li className="timeline-item" key={event.id}>
            <TimelineCard event={event} isSelected={event.id === selectedEventId} onSelect={onSelectEvent} />
          </li>
        ))}
      </ol>
    </section>
  );
}
