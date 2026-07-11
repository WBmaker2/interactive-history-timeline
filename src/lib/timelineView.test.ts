import { describe, expect, it } from "vitest";
import { buildTimelineItems, filterTimelineEvents } from "./timelineView";
import type { TimelineEvent } from "../types";

const events: TimelineEvent[] = [
  {
    id: "foundation",
    year: 1392,
    title: "조선 건국",
    description: "새로운 나라 조선이 시작되었습니다.",
    groupName: "1모둠",
    category: "정치",
    source: "default"
  },
  {
    id: "gyeongguk",
    year: 1394,
    title: "한양 천도",
    description: "수도를 한양으로 옮겼습니다.",
    groupName: "2모둠",
    category: "정치",
    source: "default"
  },
  {
    id: "hunmin",
    year: 1446,
    title: "훈민정음 반포",
    description: "백성을 위한 새로운 글자를 널리 알렸습니다.",
    groupName: "1모둠",
    category: "문화",
    source: "default"
  },
  {
    id: "imjin",
    year: 1592,
    title: "임진왜란",
    description: "Japan의 침략에 맞서 나라를 지켰습니다.",
    groupName: "3모둠",
    category: "전쟁",
    source: "user"
  }
];

describe("filterTimelineEvents", () => {
  it("finds Korean titles and descriptions without changing the source events", () => {
    const titleMatches = filterTimelineEvents(events, { query: "훈민정음", groupName: "", category: "" });
    const descriptionMatches = filterTimelineEvents(events, { query: "백성을 위한", groupName: "", category: "" });

    expect(titleMatches.map((event) => event.id)).toEqual(["hunmin"]);
    expect(descriptionMatches.map((event) => event.id)).toEqual(["hunmin"]);
    expect(events.map((event) => event.id)).toEqual(["foundation", "gyeongguk", "hunmin", "imjin"]);
  });

  it("matches searches without regard to case", () => {
    const matches = filterTimelineEvents(events, { query: "jApAn", groupName: "", category: "" });

    expect(matches.map((event) => event.id)).toEqual(["imjin"]);
  });

  it("limits results by selected group and category", () => {
    const matches = filterTimelineEvents(events, { query: "", groupName: "1모둠", category: "문화" });

    expect(matches.map((event) => event.id)).toEqual(["hunmin"]);
  });

  it("returns every event when filters are empty", () => {
    const matches = filterTimelineEvents(events, { query: "", groupName: "", category: "" });

    expect(matches).toEqual(events);
  });
});

describe("buildTimelineItems", () => {
  it.each([
    ["0-year gap", 1400, 1400, 0, 24],
    ["2-year gap", 1400, 1402, 2, 35],
    ["146-year gap", 1446, 1592, 146, 163],
    ["183-year gap at the cap", 1400, 1583, 183, 180]
  ])("calculates the exact visual gap for a %s", (_, previousYear, year, expectedYears, expectedPixels) => {
    const items = buildTimelineItems([
      { ...events[0], id: "previous", year: previousYear },
      { ...events[1], id: "current", year }
    ]);

    expect(items[0]).toMatchObject({ yearsFromPrevious: null, visualGapPx: 0 });
    expect(items[1]).toMatchObject({ yearsFromPrevious: expectedYears, visualGapPx: expectedPixels });
  });

  it("uses a bounded larger visual gap for longer spans", () => {
    const items = buildTimelineItems([
      events[0],
      { ...events[0], id: "early", year: 1400, title: "초기 사건" },
      events[2],
      events[3]
    ]);

    expect(items[0]).toMatchObject({ yearsFromPrevious: null, visualGapPx: 0 });
    expect(items[1]).toMatchObject({ yearsFromPrevious: 8 });
    expect(items[3]).toMatchObject({ yearsFromPrevious: 146 });
    expect(items[3].visualGapPx).toBeGreaterThan(items[1].visualGapPx);
    expect(items.slice(1).every((item) => item.visualGapPx >= 24 && item.visualGapPx <= 180)).toBe(true);
  });
});
