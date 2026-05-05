import type { ExportPayload, UserTimelineEvent, ViewMode } from "../types";
import { isGroupColor } from "./timeline";
import { sortEvents } from "./timeline";

export const USER_EVENTS_STORAGE_KEY = "historyTimeline:userEvents";
export const VIEW_MODE_STORAGE_KEY = "historyTimeline:viewMode";

type SavedState = {
  events: UserTimelineEvent[];
  viewMode: ViewMode;
};

export function loadSavedState(): SavedState {
  return {
    events: loadEvents(),
    viewMode: loadViewMode()
  };
}

export function saveEvents(events: UserTimelineEvent[]): void {
  try {
    localStorage.setItem(USER_EVENTS_STORAGE_KEY, JSON.stringify(sortEvents(events)));
  } catch {
    // Storage can fail in privacy modes. The app should keep working in memory.
  }
}

export function saveViewMode(viewMode: ViewMode): void {
  try {
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
  } catch {
    // Storage failure is non-fatal for classroom use.
  }
}

export function buildExportPayload(events: UserTimelineEvent[]): ExportPayload {
  return {
    app: "interactive-history-timeline",
    exportedAt: new Date().toISOString(),
    events: sortEvents(events)
  };
}

function loadEvents(): UserTimelineEvent[] {
  try {
    const raw = localStorage.getItem(USER_EVENTS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return sortEvents(parsed.filter(isUserTimelineEvent));
  } catch {
    return [];
  }
}

function loadViewMode(): ViewMode {
  try {
    const raw = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return raw === "vertical" || raw === "horizontal" ? raw : "horizontal";
  } catch {
    return "horizontal";
  }
}

function isUserTimelineEvent(value: unknown): value is UserTimelineEvent {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const event = value as Record<string, unknown>;
  return (
    typeof event.id === "string" &&
    Number.isInteger(event.year) &&
    typeof event.title === "string" &&
    typeof event.description === "string" &&
    event.source === "user" &&
    (event.groupName === undefined || typeof event.groupName === "string") &&
    (event.groupColor === undefined ||
      (typeof event.groupColor === "string" && isGroupColor(event.groupColor))) &&
    (event.imageUrl === undefined || typeof event.imageUrl === "string") &&
    (event.category === undefined || typeof event.category === "string")
  );
}
