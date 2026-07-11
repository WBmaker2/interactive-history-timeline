import {
  validateEventList as validateSharedEventList,
  validateEventOperation as validateSharedEventOperation
} from "../../shared/eventPolicy.mjs";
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
  | { type: "error"; message: string };

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(normalizeRoomCode(code));
}

export function validateRoomEvents(events: UserTimelineEvent[]): string | null {
  const validation = validateSharedEventList(events);
  return validation.ok ? null : validation.message;
}

export function validateEventOperation(operation: EventOperation): string | null {
  const validation = validateSharedEventOperation(operation);
  return validation.ok ? null : validation.message;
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
