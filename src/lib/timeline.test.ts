import { describe, expect, it } from "vitest";
import {
  createUserEvent,
  IMPORT_LIMITS,
  parseImportedEvents,
  sortEvents,
  validateEventInput
} from "./timeline";
import type { EventInput, TimelineEvent } from "../types";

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
  const validInput: EventInput = {
    year: "1450",
    title: "측우기 정리",
    description: "과학 문화의 흐름을 살펴봅니다.",
    imageUrl: "",
    groupName: "3조",
    category: "과학",
    groupColor: "blue"
  };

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

  it("accepts portable raster image data URLs", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 발전을 살펴봅니다.",
      imageUrl: "data:image/webp;base64,UklGRg=="
    });

    expect(result.ok).toBe(true);
  });

  it("rejects non-raster image data URLs", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 발전을 살펴봅니다.",
      imageUrl: "data:image/svg+xml;base64,PHN2Zy8+"
    });

    expect(result).toEqual({ ok: false, message: "이미지 URL은 http 또는 https 주소로 입력해 주세요." });
  });

  it("rejects raster data URLs whose encoded image exceeds 180KB", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 발전을 살펴봅니다.",
      imageUrl: `data:image/webp;base64,${"A".repeat(245_764)}`
    });

    expect(result).toEqual({ ok: false, message: "이미지 URL은 http 또는 https 주소로 입력해 주세요." });
  });

  it("defaults missing or blank group color to blue", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 흐름을 살펴봅니다.",
      imageUrl: "",
      groupName: "3조",
      category: "과학",
      groupColor: ""
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.groupColor).toBe("blue");
      expect(result.value.groupName).toBe("3조");
    }
  });

  it("keeps an explicit valid group color on user input", () => {
    const result = validateEventInput({
      year: "1450",
      title: "측우기 정리",
      description: "과학 문화의 흐름을 살펴봅니다.",
      imageUrl: "",
      groupColor: "violet",
      groupName: "2조"
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.groupColor).toBe("violet");
      expect(result.value.groupName).toBe("2조");
    }
  });

  it.each([
    ["title", "가".repeat(IMPORT_LIMITS.title + 1)],
    ["description", "가".repeat(IMPORT_LIMITS.description + 1)],
    ["groupName", "가".repeat(IMPORT_LIMITS.groupName + 1)],
    ["category", "가".repeat(IMPORT_LIMITS.category + 1)],
    ["imageUrl", `https://example.com/${"a".repeat(IMPORT_LIMITS.imageSource)}`]
  ] as const)("rejects direct input whose %s exceeds its import limit", (field, value) => {
    expect(validateEventInput({ ...validInput, [field]: value }).ok).toBe(false);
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

  it("normalizes invalid imported group colors to blue", () => {
    const payload = JSON.stringify({
      app: "interactive-history-timeline",
      events: [
        {
          id: "u1",
          year: 1500,
          title: "가져온 사건",
          description: "가져오기 검사",
          groupName: "모둠A",
          groupColor: "invalid-color",
          category: "문화",
          source: "user"
        }
      ]
    });

    const result = parseImportedEvents(payload);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value[0]).toMatchObject({
        id: "u1",
        title: "가져온 사건",
        groupName: "모둠A",
        category: "문화",
        groupColor: "blue"
      });
    }
  });

  it("regenerates reserved and repeated imported ids", () => {
    const reserved = new Set(["joseon-founded"]);
    const result = parseImportedEvents(
      JSON.stringify({
        app: "interactive-history-timeline",
        version: 2,
        events: [
          { id: "joseon-founded", year: 1450, title: "A", description: "설명", source: "user" },
          { id: "same", year: 1451, title: "B", description: "설명", source: "user" },
          { id: "same", year: 1452, title: "C", description: "설명", source: "user" }
        ]
      }),
      reserved
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(new Set(result.value.map((event) => event.id)).size).toBe(3);
      expect(result.value.some((event) => event.id === "joseon-founded")).toBe(false);
    }
  });

  it("rejects payloads from another app", () => {
    expect(
      parseImportedEvents(
        JSON.stringify({
          app: "another-timeline",
          events: [{ year: 1450, title: "사건", description: "설명" }]
        })
      ).ok
    ).toBe(false);
  });

  it("rejects unsupported export versions", () => {
    expect(
      parseImportedEvents(
        JSON.stringify({
          app: "interactive-history-timeline",
          version: 3,
          events: [{ year: 1450, title: "사건", description: "설명" }]
        })
      ).ok
    ).toBe(false);
  });

  it("rejects payloads larger than one megabyte", () => {
    const payload = JSON.stringify({
      events: [{ year: 1450, title: "사건", description: "설명", category: "x".repeat(1_000_000) }]
    });

    expect(parseImportedEvents(payload).ok).toBe(false);
  });

  it("rejects imports with more than 200 events", () => {
    const events = Array.from({ length: 201 }, (_, index) => ({
      id: `event-${index}`,
      year: 1450,
      title: "사건",
      description: "설명"
    }));

    expect(parseImportedEvents(JSON.stringify({ events })).ok).toBe(false);
  });

  it.each([
    ["title", "사건 이름", "가".repeat(81)],
    ["description", "사건 설명", "가".repeat(1_001)],
    ["groupName", "그룹 이름", "가".repeat(31)],
    ["category", "카테고리", "가".repeat(31)],
    ["imageUrl", "이미지 주소", `https://example.com/${"a".repeat(300_000)}`]
  ])("rejects imports whose %s exceeds the %s limit", (field, _label, value) => {
    const result = parseImportedEvents(
      JSON.stringify({
        events: [
          {
            year: 1450,
            title: "사건",
            description: "설명",
            [field]: value
          }
        ]
      })
    );

    expect(result.ok).toBe(false);
  });
});
