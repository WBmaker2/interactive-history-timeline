import {
  COLLABORATION_EVENT_LIMITS,
  sanitizeEventList as sanitizeSharedEventList,
  sanitizeEventOperation as sanitizeSharedEventOperation,
  validateEventList as validateSharedEventList,
  validateEventOperation as validateSharedEventOperation
} from "../../shared/eventPolicy.mjs";
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN_SOURCE,
  generateRoomCode,
  isRoomCode,
  normalizeRoomCode,
  sanitizeRoomCodeInput
} from "../../shared/roomCode.mjs";
import type { UserTimelineEvent } from "../types";

export type CollaborationRole = "teacher" | "student";
export type CollaborationStatus = "idle" | "connecting" | "connected" | "error";

export type EventOperation =
  | { type: "event-upsert"; opId: string; clientId: string; updatedAt: number; event: UserTimelineEvent }
  | { type: "event-delete"; opId: string; clientId: string; updatedAt: number; eventId: string };

export type RoomSession = {
  code: string;
  role: CollaborationRole;
  events: UserTimelineEvent[];
  presence: number;
  teacherToken?: string;
};

export type ServerMessage =
  | { type: "room-session"; session: RoomSession }
  | { type: "snapshot"; events: UserTimelineEvent[]; presence: number }
  | { type: "presence"; presence: number }
  | { type: "room-ended" }
  | { type: "connection-closed"; message: string }
  | { type: "error"; message: string };

export {
  COLLABORATION_EVENT_LIMITS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN_SOURCE,
  generateRoomCode,
  isRoomCode,
  normalizeRoomCode,
  sanitizeRoomCodeInput
};

export function validateRoomEvents(events: UserTimelineEvent[]): string | null {
  const validation = validateSharedEventList(events);
  return validation.ok ? null : validation.message;
}

export function validateEventOperation(operation: EventOperation): string | null {
  const validation = validateSharedEventOperation(operation);
  return validation.ok ? null : validation.message;
}

export function sanitizeRoomEvents(events: unknown): { ok: true; value: UserTimelineEvent[] } | { ok: false; message: string } {
  const result = sanitizeSharedEventList(events);
  return result.ok ? { ok: true, value: result.value as UserTimelineEvent[] } : result;
}

export function sanitizeEventOperation(operation: unknown): { ok: true; value: EventOperation } | { ok: false; message: string } {
  const result = sanitizeSharedEventOperation(operation);
  return result.ok ? { ok: true, value: result.value as EventOperation } : result;
}

export function createClientId(): string {
  return createIdentifier("client");
}

export function createOperationId(): string {
  return createIdentifier("op");
}

function createIdentifier(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
