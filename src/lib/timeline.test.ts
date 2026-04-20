import { describe, expect, it } from "vitest";
import { createUserEvent, parseImportedEvents, sortEvents, validateEventInput } from "./timeline";
import type { TimelineEvent } from "../types";

describe("sortEvents", () => {
  it("sorts events by year and then title", () => {
    const events: TimelineEvent[] = [
      { id: "c", year: 1446, title: "훈민정음 반포", description: "반포", source: "default" },
      { id: "a", year: 1392, title: "조선 건국", description: "건국", source: "default" },
      { id: "b", year: 1443, title: "훈민정음 창제", description: "창제", source: "default" }
    ];

    expect(sortEvents(events).map((event) => event.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the original array", () => {
    const events: TimelineEvent[] = [
      { id: "late", year: 1600, title: "늦은 사건", description: "뒤", source: "default" },
      { id: "early", year: 1400, title: "이른 사건", description: "앞", source: "default" }
    ];

    sortEvents(events);

    expect(events.map((event) => event.id)).toEqual(["late", "early"]);
  });
});

describe("validateEventInput", () => {
  it("requires year, title, and description", () => {
    const result = validateEventInput({ year: "", title: "", description: "", imageUrl: "" });

    expect(result.ok).toBe(false);
  });

  it("accepts an empty image URL", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 발전을 살펴봅니다.",
      imageUrl: ""
    });

    expect(result.ok).toBe(true);
  });

  it("rejects invalid image URLs", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 발전을 살펴봅니다.",
      imageUrl: "not a url"
    });

    expect(result.ok).toBe(false);
  });
});

describe("createUserEvent", () => {
  it("creates a trimmed user event from valid input", () => {
    const result = createUserEvent({
      year: "1450",
      title: " 측우기 정리 ",
      description: " 과학 문화의 흐름을 살펴봅니다. ",
      imageUrl: ""
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toMatchObject({
        year: 1450,
        title: "측우기 정리",
        description: "과학 문화의 흐름을 살펴봅니다.",
        source: "user"
      });
    }
  });
});

describe("parseImportedEvents", () => {
  it("rejects malformed JSON payloads without throwing", () => {
    expect(parseImportedEvents("{bad json").ok).toBe(false);
  });

  it("accepts export payloads with events", () => {
    const payload = JSON.stringify({
      app: "interactive-history-timeline",
      events: [{ id: "u1", year: 1500, title: "사건", description: "설명", source: "user" }]
    });

    const result = parseImportedEvents(payload);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toHaveLength(1);
      expect(result.value[0].title).toBe("사건");
    }
  });
});
