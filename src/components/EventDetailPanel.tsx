import type { TimelineEvent } from "../types";

type EventDetailPanelProps = {
  event?: TimelineEvent;
};

export function EventDetailPanel({ event }: EventDetailPanelProps) {
  return (
    <aside className="detail-panel" role="region" aria-label="선택한 사건 상세">
      <div className="panel-heading">
        <p className="eyebrow">상세 보기</p>
        <h2>선택한 사건</h2>
      </div>

      {event ? (
        <article className="detail-card">
          <div className="detail-media">
            {event.imageUrl ? (
              <img src={event.imageUrl} alt={`${event.title} 관련 이미지`} width="280" height="180" />
            ) : (
              <div className="detail-badge" aria-hidden="true">
                史
              </div>
            )}
          </div>
          <p className="detail-year">{event.year}년</p>
          <h3>{event.title}</h3>
          <p>{event.description}</p>
          {event.category ? <p className="category-chip">{event.category}</p> : null}
        </article>
      ) : (
        <p className="empty-state">연표에서 사건을 선택하면 자세한 설명이 여기에 나타납니다.</p>
      )}
    </aside>
  );
}
