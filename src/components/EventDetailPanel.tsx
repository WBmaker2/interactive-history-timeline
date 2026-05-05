import type { TimelineEvent } from "../types";

type EventDetailPanelProps = {
  event?: TimelineEvent;
  onEdit?: () => void;
  onDelete?: () => void;
};

export function EventDetailPanel({ event, onEdit, onDelete }: EventDetailPanelProps) {
  const canModify = event?.source === "user";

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
          {(event.groupName || event.category) ? (
            <div className="detail-tags" aria-label="그룹 정보">
              {event.groupName ? <p className="detail-chip">{event.groupName}</p> : null}
              {event.category ? <p className="detail-chip">{event.category}</p> : null}
            </div>
          ) : null}
          <p>{event.description}</p>
          {canModify ? (
            <div className="detail-actions">
              <button className="secondary-button" type="button" onClick={onEdit}>
                사건 수정
              </button>
              <button className="danger-button" type="button" onClick={onDelete}>
                사건 삭제
              </button>
            </div>
          ) : null}
        </article>
      ) : (
        <p className="empty-state">연표에서 사건을 선택하면 자세한 설명이 여기에 나타납니다.</p>
      )}
    </aside>
  );
}
