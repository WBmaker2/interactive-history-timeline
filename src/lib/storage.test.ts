import { beforeEach, describe, expect, it } from "vitest";
import { buildExportPayload, loadSavedState, saveEvents, saveViewMode } from "./storage";
import type { UserTimelineEvent } from "../types";

function ensureLocalStorage(): Storage {
  const existing = globalThis.localStorage;

  if (typeof existing === "undefined" || typeof existing.clear !== "function") {
    const values = new Map<string, string>();
    const fallback: Storage = {
      getItem: (key) => (values.has(key) ? values.get(key) ?? null : null),
      setItem: (key, value) => {
        values.set(key, String(value));
      },
      removeItem: (key) => {
        values.delete(key);
      },
      clear: () => {
        values.clear();
      },
      key: (index) => {
        const keys = [...values.keys()];
        return keys[index] ?? null;
      },
      get length() {
        return values.size;
      }
    };

    Object.defineProperty(globalThis, "localStorage", {
      value: fallback,
      configurable: true
    });

    return fallback;
  }

  return existing;
}

const sampleEvents: UserTimelineEvent[] = [
  {
    id: "u1",
    year: 1500,
    title: "사건",
    description: "설명",
    groupName: "2조",
    groupColor: "violet",
    category: "과학",
    source: "user"
  }
];

describe("storage", () => {
  beforeEach(() => {
    ensureLocalStorage().clear();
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
