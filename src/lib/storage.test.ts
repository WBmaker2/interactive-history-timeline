import { beforeEach, describe, expect, it } from "vitest";
import { buildExportPayload, loadSavedState, saveEvents, saveViewMode } from "./storage";
import type { UserTimelineEvent } from "../types";

const sampleEvents: UserTimelineEvent[] = [
  {
    id: "u1",
    year: 1500,
    title: "사건",
    description: "설명",
    source: "user"
  }
];

describe("storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves and loads user events", () => {
    saveEvents(sampleEvents);

    expect(loadSavedState().events).toEqual(sampleEvents);
  });

  it("saves and loads view mode", () => {
    saveViewMode("vertical");

    expect(loadSavedState().viewMode).toBe("vertical");
  });

  it("falls back safely when stored event JSON is corrupted", () => {
    localStorage.setItem("historyTimeline:userEvents", "{bad");

    expect(loadSavedState().events).toEqual([]);
  });

  it("falls back to horizontal when stored view mode is invalid", () => {
    localStorage.setItem("historyTimeline:viewMode", "diagonal");

    expect(loadSavedState().viewMode).toBe("horizontal");
  });

  it("builds an export payload with app metadata", () => {
    const payload = buildExportPayload(sampleEvents);

    expect(payload.app).toBe("interactive-history-timeline");
    expect(payload.events).toEqual(sampleEvents);
    expect(payload.exportedAt).toEqual(expect.any(String));
  });
});
