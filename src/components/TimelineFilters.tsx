import type { TimelineEvent } from "../types";
import type { TimelineFilters as TimelineFiltersValue } from "../lib/timelineView";

type TimelineFiltersProps = {
  events: TimelineEvent[];
  filters: TimelineFiltersValue;
  onChange: (filters: TimelineFiltersValue) => void;
};

function getFilterOptions(events: TimelineEvent[], field: "groupName" | "category"): string[] {
  return [...new Set(events.map((event) => event[field]).filter((value): value is string => Boolean(value)))].sort(
    (first, second) => first.localeCompare(second, "ko")
  );
}

export function TimelineFilters({ events, filters, onChange }: TimelineFiltersProps) {
  const groupNames = getFilterOptions(events, "groupName");
  const categories = getFilterOptions(events, "category");
  const hasActiveFilters = Boolean(filters.query.trim() || filters.groupName || filters.category);

  return (
    <form className="timeline-filters" aria-label="사건 필터" onSubmit={(event) => event.preventDefault()}>
      <label className="timeline-filter-search">
        <span>사건 검색</span>
        <input
          type="search"
          value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
          placeholder="사건 이름이나 설명 검색"
        />
      </label>
      <label>
        <span>연표 모둠</span>
        <select
          value={filters.groupName}
          onChange={(event) => onChange({ ...filters, groupName: event.target.value })}
        >
          <option value="">모든 모둠</option>
          {groupNames.map((groupName) => (
            <option key={groupName} value={groupName}>
              {groupName}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>연표 카테고리</span>
        <select
          value={filters.category}
          onChange={(event) => onChange({ ...filters, category: event.target.value })}
        >
          <option value="">모든 카테고리</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </label>
      {hasActiveFilters ? (
        <button type="button" className="timeline-filter-reset" onClick={() => onChange({ query: "", groupName: "", category: "" })}>
          필터 초기화
        </button>
      ) : null}
    </form>
  );
}
