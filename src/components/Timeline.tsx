import type { CSSProperties } from "react";
import { buildTimelineItems, type TimelineFilters as TimelineFiltersValue } from "../lib/timelineView";
import type { TimelineEvent, ViewMode } from "../types";
import { TimelineCard } from "./TimelineCard";
import { TimelineFilters } from "./TimelineFilters";

type TimelineProps = {
  events: TimelineEvent[];
  filterOptionsEvents: TimelineEvent[];
  filters: TimelineFiltersValue;
  selectedEventId: string;
  viewMode: ViewMode;
  onFiltersChange: (filters: TimelineFiltersValue) => void;
  onSelectEvent: (eventId: string) => void;
};

export function Timeline({
  events,
  filterOptionsEvents,
  filters,
  selectedEventId,
  viewMode,
  onFiltersChange,
  onSelectEvent
}: TimelineProps) {
  const items = buildTimelineItems(events);

  return (
    <section className="timeline-panel" aria-labelledby="timeline-heading">
      <div className="panel-heading">
        <p className="eyebrow">조선 전기 흐름</p>
        <h2 id="timeline-heading">역사 연표</h2>
      </div>
      <TimelineFilters events={filterOptionsEvents} filters={filters} onChange={onFiltersChange} />
      {items.length === 0 ? <p className="timeline-empty-state">조건에 맞는 사건이 없습니다.</p> : null}
      <ol className="timeline-list" aria-label="역사 연표" data-view-mode={viewMode}>
        {items.map(({ event, yearsFromPrevious, visualGapPx }) => {
          const hasGap = yearsFromPrevious !== null && yearsFromPrevious > 0;
          const gapSummary = hasGap ? `이전 사건에서 ${yearsFromPrevious}년 뒤` : undefined;
          const gapSummaryId = hasGap ? `timeline-gap-${event.id}` : undefined;

          return (
            <li
              className="timeline-item"
              key={event.id}
              style={{ "--timeline-gap": `${visualGapPx}px` } as CSSProperties}
            >
              {hasGap ? (
                <span id={gapSummaryId} className="timeline-gap-label" aria-label={gapSummary}>
                  {yearsFromPrevious}년 뒤
                </span>
              ) : null}
              <TimelineCard
                event={event}
                isSelected={event.id === selectedEventId}
                previousGapSummaryId={gapSummaryId}
                onSelect={onSelectEvent}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
