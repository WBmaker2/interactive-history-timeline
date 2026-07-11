import type { TimelineEvent } from "../types";

type ClassSummaryProps = {
  events: TimelineEvent[];
  selectedEvent?: TimelineEvent;
  userEventCount: number;
};

export function ClassSummary({ events, selectedEvent, userEventCount }: ClassSummaryProps) {
  const years = events.map((event) => event.year);
  const startYear = years.length > 0 ? Math.min(...years) : null;
  const endYear = years.length > 0 ? Math.max(...years) : null;
  const rangeLabel = startYear !== null && endYear !== null ? `${startYear}-${endYear}년` : "연표 없음";

  return (
    <section className="class-summary" role="region" aria-label="교사용 수업 요약">
      <div className="summary-item">
        <span className="summary-label">전체</span>
        <strong>전체 {events.length}개</strong>
      </div>
      <div className="summary-item">
        <span className="summary-label">모둠</span>
        <strong>학생 추가 {userEventCount}개</strong>
      </div>
      <div className="summary-item">
        <span className="summary-label">범위</span>
        <strong>{rangeLabel}</strong>
      </div>
      <div className="summary-item summary-item-wide">
        <span className="summary-label">선택 사건</span>
        <strong>{selectedEvent ? selectedEvent.title : "선택 없음"}</strong>
      </div>
    </section>
  );
}
