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

export type InboundServerMessage = Exclude<ServerMessage, { type: "connection-closed" }>;

export const COLLABORATION_SERVER_PROTOCOL_ERROR = "협업 서버 응답 형식이 올바르지 않습니다.";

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

export function sanitizeInboundServerMessage(
  value: unknown
): { ok: true; value: InboundServerMessage } | { ok: false; message: string } {
  if (!isRecord(value) || typeof value.type !== "string") {
    return invalidServerMessage();
  }

  if (value.type === "room-session") {
    if (!isRecord(value.session)) {
      return invalidServerMessage();
    }
    const code = normalizeRoomCode(value.session.code);
    const role = value.session.role;
    const presence = value.session.presence;
    const eventResult = sanitizeRoomEvents(value.session.events);
    const teacherToken = value.session.teacherToken;
    if (
      !isRoomCode(code) ||
      (role !== "teacher" && role !== "student") ||
      !isPositiveInteger(presence) ||
      !eventResult.ok ||
      (teacherToken !== undefined && !isNonEmptyString(teacherToken, 200)) ||
      (role === "student" && teacherToken !== undefined)
    ) {
      return invalidServerMessage();
    }

    return {
      ok: true,
      value: {
        type: "room-session",
        session: {
          code,
          role,
          presence,
          events: eventResult.value,
          ...(teacherToken !== undefined ? { teacherToken } : {})
        }
      }
    };
  }

  if (value.type === "snapshot") {
    const eventResult = sanitizeRoomEvents(value.events);
    if (!eventResult.ok || !isPositiveInteger(value.presence)) {
      return invalidServerMessage();
    }
    return { ok: true, value: { type: "snapshot", events: eventResult.value, presence: value.presence } };
  }

  if (value.type === "presence") {
    return isPositiveInteger(value.presence)
      ? { ok: true, value: { type: "presence", presence: value.presence } }
      : invalidServerMessage();
  }

  if (value.type === "room-ended") {
    return { ok: true, value: { type: "room-ended" } };
  }

  if (value.type === "error" && isNonEmptyString(value.message, 1_000)) {
    return { ok: true, value: { type: "error", message: value.message } };
  }

  return invalidServerMessage();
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

function invalidServerMessage(): { ok: false; message: string } {
  return { ok: false, message: COLLABORATION_SERVER_PROTOCOL_ERROR };
}
