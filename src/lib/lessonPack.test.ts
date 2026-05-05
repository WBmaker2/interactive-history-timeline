import { describe, expect, it } from "vitest";
import { buildStarterLessonPayload } from "./lessonPack";

describe("buildStarterLessonPayload", () => {
  it("builds a valid import payload with sorted starter events", () => {
    const payload = buildStarterLessonPayload();

    expect(payload.app).toBe("interactive-history-timeline");
    expect(payload.events.length).toBeGreaterThan(2);
    expect(payload.events.map((event) => event.source)).toEqual(payload.events.map(() => "user"));
    expect(payload.events.map((event) => event.year)).toEqual(
      [...payload.events].map((event) => event.year).sort((a, b) => a - b)
    );
  });
});
