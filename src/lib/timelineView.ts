import type { TimelineEvent } from "../types";

export type TimelineFilters = {
  query: string;
  groupName: string;
  category: string;
};

export type TimelineItem = {
  event: TimelineEvent;
  yearsFromPrevious: number | null;
  visualGapPx: number;
};

export function filterTimelineEvents(events: TimelineEvent[], filters: TimelineFilters): TimelineEvent[] {
  const query = filters.query.trim().toLocaleLowerCase();

  return events.filter((event) => {
    const matchesQuery =
      !query ||
      event.title.toLocaleLowerCase().includes(query) ||
      event.description.toLocaleLowerCase().includes(query);
    const matchesGroup = !filters.groupName || event.groupName === filters.groupName;
    const matchesCategory = !filters.category || event.category === filters.category;

    return matchesQuery && matchesGroup && matchesCategory;
  });
}

export function buildTimelineItems(events: TimelineEvent[]): TimelineItem[] {
  return events.map((event, index) => {
    if (index === 0) {
      return { event, yearsFromPrevious: null, visualGapPx: 0 };
    }

    const yearsFromPrevious = Math.max(0, event.year - events[index - 1].year);
    const visualGapPx = Math.round(Math.min(180, Math.max(24, 18 + Math.sqrt(yearsFromPrevious) * 12)));

    return { event, yearsFromPrevious, visualGapPx };
  });
}
