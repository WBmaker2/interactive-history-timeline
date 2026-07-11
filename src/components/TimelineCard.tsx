import type { TimelineEvent } from "../types";

type TimelineCardProps = {
  event: TimelineEvent;
  isSelected: boolean;
  previousGapSummaryId?: string;
  onSelect: (eventId: string) => void;
};

export function TimelineCard({ event, isSelected, previousGapSummaryId, onSelect }: TimelineCardProps) {
  return (
    <button
      type="button"
      className="timeline-card"
      data-selected={isSelected}
      aria-pressed={isSelected}
      aria-describedby={previousGapSummaryId}
      onClick={() => onSelect(event.id)}
    >
      <span className="timeline-card-media" aria-hidden={!event.imageUrl}>
        {event.imageUrl ? (
          <img src={event.imageUrl} alt={`${event.title} 관련 이미지`} width="96" height="72" loading="lazy" />
        ) : (
          <span className="timeline-badge" aria-hidden="true">
            史
          </span>
        )}
      </span>
      <span className="timeline-card-content">
        <span className="timeline-year">{event.year}</span>
        <span className="timeline-meta-tags">
          {event.groupName ? <span className={`group-chip token-${event.groupColor ?? "blue"}`}>{event.groupName}</span> : null}
          {event.category ? <span className="category-chip">{event.category}</span> : null}
        </span>
        <span className="timeline-title">{event.title}</span>
        <span className="timeline-description">{event.description}</span>
      </span>
    </button>
  );
}
