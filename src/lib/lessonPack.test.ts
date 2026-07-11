import { describe, expect, it } from "vitest";
import { defaultEvents } from "../data/defaultEvents";
import { buildStarterLessonPayload, getStarterLessonPacks } from "./lessonPack";
import { sortEvents } from "./timeline";

describe("buildStarterLessonPayload", () => {
  it("lists starter packs in fixed Korean classroom order", () => {
    const packs = getStarterLessonPacks();

    expect(packs.map((pack) => pack.id)).toEqual([
      "joseon-foundation",
      "culture-science",
      "war-diplomacy"
    ]);

    for (const pack of packs) {
      expect(pack.title).toBeTypeOf("string");
      expect(pack.topic).toBeTypeOf("string");
      expect(pack.yearRange).toMatch(/^\d{4}-\d{4}$/);
      expect(Array.isArray(pack.events)).toBe(true);
      expect(pack.events.length).toBeGreaterThan(0);
      expect(pack.events.every((event) => event.source === "user")).toBe(true);
    }
  });

  it("builds a valid import payload with sorted starter events", () => {
    const packs = getStarterLessonPacks();
    const payload = buildStarterLessonPayload("joseon-foundation");
    const sourceEvents = [...packs[0].events];

    expect(payload.app).toBe("interactive-history-timeline");
    expect(payload.exportedAt).toBeTypeOf("string");
    expect(Number.isNaN(Date.parse(payload.exportedAt))).toBe(false);
    expect(payload.events.length).toBe(packs[0].events.length);
    expect(payload.events.map((event) => event.source)).toEqual(payload.events.map(() => "user"));
    expect(payload.events).toEqual(sortEvents(sourceEvents));
    expect(packs[0].events).toEqual(sourceEvents);
  });

  it("does not mutate starter pack sources while exporting", () => {
    const packs = getStarterLessonPacks();
    const snapshot = packs.map((pack) => ({
      events: pack.events.map((event) => ({ ...event }))
    }));

    buildStarterLessonPayload("culture-science");
    buildStarterLessonPayload("war-diplomacy");
    buildStarterLessonPayload("joseon-foundation");

    for (let i = 0; i < packs.length; i += 1) {
      expect(packs[i].events).toEqual(snapshot[i].events);
      expect(packs[i].events.map((event) => event.id)).toEqual(snapshot[i].events.map((event) => event.id));
    }
  });

  it("falls back to the first pack for unknown ids and keeps sorted order", () => {
    const packs = getStarterLessonPacks();
    const payload = buildStarterLessonPayload("does-not-exist");
    const fallbackSorted = sortEvents([...packs[0].events]);

    expect(payload.events).toEqual(fallbackSorted);
  });

  it("contains only supplemental student samples with no default event ids", () => {
    const packs = getStarterLessonPacks();
    const defaultIds = new Set(defaultEvents.map((event) => event.id));

    expect(Object.fromEntries(packs.map((pack) => [pack.id, pack.events.map((event) => event.id).sort()]))).toEqual({
      "joseon-foundation": ["sample-cheugugi", "sample-hangul-study", "sample-jiphyeonjeon"],
      "culture-science": ["sample-cheugugi", "sample-hangul-study", "sample-jiphyeonjeon"],
      "war-diplomacy": ["sample-myeongnyang"]
    });
    expect(packs.every((pack) => pack.events.every((event) => !defaultIds.has(event.id)))).toBe(true);
  });
});
