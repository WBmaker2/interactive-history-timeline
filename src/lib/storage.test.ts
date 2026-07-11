import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultEvents } from "../data/defaultEvents";
import {
  buildExportPayload,
  loadSavedState,
  saveEvents,
  saveViewMode,
  USER_EVENTS_STORAGE_KEY
} from "./storage";
import type { UserTimelineEvent } from "../types";

function ensureLocalStorage(): Storage {
  if (typeof window !== "undefined") {
    Object.defineProperty(globalThis, "Storage", {
      value: window.Storage,
      configurable: true
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: window.localStorage,
      configurable: true
    });
  }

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

function unsafeStoredEvents(): UserTimelineEvent[] {
  return [
    { ...sampleEvents[0], id: "joseon-founded", year: 1450, title: "기본 ID 충돌" },
    { ...sampleEvents[0], id: "same", year: 1451, title: "중복 A" },
    { ...sampleEvents[0], id: "same", year: 1452, title: "중복 B" },
    { ...sampleEvents[0], id: " ", year: 1453, title: "빈 ID" }
  ];
}

function expectSafeLoadedIds(events: UserTimelineEvent[]) {
  const ids = events.map((event) => event.id);
  const defaultIds = new Set(defaultEvents.map((event) => event.id));

  expect(new Set(ids).size).toBe(events.length);
  expect(ids.every((id) => id.trim().length > 0)).toBe(true);
  expect(ids.every((id) => !defaultIds.has(id))).toBe(true);
}

const invalidStoredImageSources = [
  ["SVG", "data:image/svg+xml;base64,PHN2Zy8+"],
  ["GIF", "data:image/gif;base64,R0lGODlhAQABAIAAAAUEBA=="],
  ["180KB 초과 PNG", `data:image/png;base64,${"A".repeat(245_764)}`]
] as const;

describe("storage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    ensureLocalStorage().clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves and loads user events", () => {
    saveEvents(sampleEvents);

    expect(loadSavedState().events).toEqual(sampleEvents);
  });

  it("migrates legacy event arrays without a warning", () => {
    localStorage.setItem("historyTimeline:userEvents", JSON.stringify(sampleEvents));

    expect(loadSavedState()).toMatchObject({ events: sampleEvents });
    expect(loadSavedState().loadWarning).toBeUndefined();
  });

  it("normalizes unsafe ids while loading legacy event arrays", () => {
    localStorage.setItem("historyTimeline:userEvents", JSON.stringify(unsafeStoredEvents()));

    expectSafeLoadedIds(loadSavedState().events);
  });

  it("writes and reads a version 2 event envelope", () => {
    expect(saveEvents(sampleEvents)).toEqual({ ok: true });
    expect(JSON.parse(localStorage.getItem("historyTimeline:userEvents") ?? "")).toEqual({
      version: 2,
      events: sampleEvents
    });
    expect(loadSavedState().events).toEqual(sampleEvents);
  });

  it("normalizes unsafe ids while loading version 2 envelopes", () => {
    localStorage.setItem(
      "historyTimeline:userEvents",
      JSON.stringify({ version: 2, events: unsafeStoredEvents() })
    );

    expectSafeLoadedIds(loadSavedState().events);
  });

  describe.each([
    ["legacy 배열", (events: UserTimelineEvent[]) => events],
    ["version 2 envelope", (events: UserTimelineEvent[]) => ({ version: 2, events })]
  ] as const)("%s 이미지 복원", (_label, wrapEvents) => {
    it.each(invalidStoredImageSources)("%s 데이터 URL을 손상 상태로 처리하고 원문을 보존한다", (_source, imageUrl) => {
      const raw = JSON.stringify(wrapEvents([{ ...sampleEvents[0], imageUrl }]));
      localStorage.setItem(USER_EVENTS_STORAGE_KEY, raw);

      expect(loadSavedState()).toEqual({
        events: [],
        viewMode: "horizontal",
        loadWarning: "corrupt-events"
      });
      expect(localStorage.getItem(USER_EVENTS_STORAGE_KEY)).toBe(raw);
    });
  });

  it("saves and loads view mode", () => {
    saveViewMode("vertical");

    expect(loadSavedState().viewMode).toBe("vertical");
  });

  it("falls back safely when stored event JSON is corrupted", () => {
    localStorage.setItem("historyTimeline:userEvents", "{bad");

    expect(loadSavedState().events).toEqual([]);
    expect(loadSavedState().loadWarning).toBe("corrupt-events");
  });

  it("returns a failed result when browser storage rejects a write", () => {
    vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });

    expect(saveEvents(sampleEvents)).toEqual({ ok: false, reason: "write-failed" });
  });

  it("falls back to horizontal when stored view mode is invalid", () => {
    localStorage.setItem("historyTimeline:viewMode", "diagonal");

    expect(loadSavedState().viewMode).toBe("horizontal");
  });

  it("builds an export payload with app metadata", () => {
    const payload = buildExportPayload(sampleEvents);

    expect(payload.app).toBe("interactive-history-timeline");
    expect(payload.version).toBe(2);
    expect(payload.events).toEqual(sampleEvents);
    expect(payload.exportedAt).toEqual(expect.any(String));
  });
});
