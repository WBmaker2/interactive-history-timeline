import type { ExportPayload, UserTimelineEvent, ViewMode } from "../types";
import { DEFAULT_EVENT_IDS as RESERVED_DEFAULT_EVENT_IDS } from "../../shared/defaultEventIds.mjs";
import { isValidImageSource } from "./imageProcessing";
import { isGroupColor } from "./timeline";
import { EXPORT_SCHEMA_VERSION, normalizeTimelineEventIds, sortEvents } from "./timeline";

export const USER_EVENTS_STORAGE_KEY = "historyTimeline:userEvents";
export const VIEW_MODE_STORAGE_KEY = "historyTimeline:viewMode";
const DEFAULT_EVENT_IDS = new Set<string>(RESERVED_DEFAULT_EVENT_IDS);

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: "write-failed" };

type SavedEventsEnvelope = {
  version: 2;
  events: UserTimelineEvent[];
};

type SavedState = {
  events: UserTimelineEvent[];
  viewMode: ViewMode;
  loadWarning?: "corrupt-events";
};

export function loadSavedState(): SavedState {
  const savedEvents = loadEvents();

  return {
    events: savedEvents.events,
    viewMode: loadViewMode(),
    ...(savedEvents.loadWarning ? { loadWarning: savedEvents.loadWarning } : {})
  };
}

export function saveEvents(events: UserTimelineEvent[]): SaveResult {
  try {
    const envelope: SavedEventsEnvelope = {
      version: EXPORT_SCHEMA_VERSION,
      events: sortEvents(events)
    };
    localStorage.setItem(USER_EVENTS_STORAGE_KEY, JSON.stringify(envelope));
    return { ok: true };
  } catch {
    return { ok: false, reason: "write-failed" };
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
    version: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    events: sortEvents(events)
  };
}

function loadEvents(): Pick<SavedState, "events" | "loadWarning"> {
  try {
    const raw = localStorage.getItem(USER_EVENTS_STORAGE_KEY);
    if (!raw) {
      return { events: [] };
    }

    const parsed: unknown = JSON.parse(raw);
    const events = Array.isArray(parsed) ? parsed : isSavedEventsEnvelope(parsed) ? parsed.events : null;
    if (!events || !events.every(isUserTimelineEvent)) {
      return { events: [], loadWarning: "corrupt-events" };
    }

    return { events: sortEvents(normalizeTimelineEventIds(events, DEFAULT_EVENT_IDS)) };
  } catch {
    return { events: [], loadWarning: "corrupt-events" };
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
    (event.imageUrl === undefined ||
      (typeof event.imageUrl === "string" && isValidImageSource(event.imageUrl))) &&
    (event.category === undefined || typeof event.category === "string")
  );
}

function isSavedEventsEnvelope(value: unknown): value is SavedEventsEnvelope {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const envelope = value as Record<string, unknown>;
  return envelope.version === EXPORT_SCHEMA_VERSION && Array.isArray(envelope.events);
}
