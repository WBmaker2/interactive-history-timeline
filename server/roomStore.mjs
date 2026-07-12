import { randomUUID } from "node:crypto";
import {
  COLLABORATION_EVENT_LIMITS,
  operationWins,
  sanitizeEventList,
  sanitizeEventOperation,
  sanitizeUserTimelineEvent
} from "../shared/eventPolicy.mjs";
import { isDefaultEventId } from "../shared/defaultEventIds.mjs";
import { generateRoomCode, isRoomCode, normalizeRoomCode } from "../shared/roomCode.mjs";

export const ROOM_IDLE_TTL_MS = 6 * 60 * 60 * 1000;

export class RoomStoreError extends Error {}

export class RoomStore {
  #rooms = new Map();
  #now;
  #codeGenerator;
  #tokenGenerator;

  constructor({ now = Date.now, codeGenerator = generateRoomCode, tokenGenerator = randomUUID } = {}) {
    this.#now = now;
    this.#codeGenerator = codeGenerator;
    this.#tokenGenerator = tokenGenerator;
  }

  createRoom(candidateEvents) {
    return this.createRoomWithExpiry(candidateEvents).session;
  }

  createRoomWithExpiry(candidateEvents) {
    const initialEvents = this.#sanitizeEvents(candidateEvents);
    const expiredCodes = this.expireIdleRooms();

    const code = this.#createUniqueCode();
    const teacherToken = this.#tokenGenerator();
    const memberId = randomUUID();
    const now = this.#now();
    const records = new Map(
      initialEvents.map((event) => [event.id, { event: cloneEvent(event), updatedAt: 0, clientId: "", deleted: false }])
    );
    const room = {
      code,
      teacherToken,
      records,
      seenOperationIds: new Set(),
      members: new Map([[memberId, "teacher"]]),
      createdAt: now,
      lastActiveAt: now
    };
    this.#rooms.set(code, room);

    return {
      session: this.#session(room, "teacher", memberId, true),
      expiredCodes
    };
  }

  joinRoom(code, teacherToken) {
    const room = this.#getActiveRoom(code);
    const role = teacherToken === room.teacherToken ? "teacher" : "student";
    const memberId = randomUUID();
    room.members.set(memberId, role);
    room.lastActiveAt = this.#now();

    return this.#session(room, role, memberId, role === "teacher");
  }

  leaveRoom(code, session) {
    const room = this.#getActiveRoom(code);
    room.members.delete(session.memberId);
    room.lastActiveAt = this.#now();
    return this.getSnapshot(room.code);
  }

  applyOperation(code, session, operation) {
    const room = this.#getActiveRoom(code);
    if (!room.members.has(session.memberId)) {
      return { accepted: false, reason: "unauthorized" };
    }

    if (isEventUpsert(operation) && isDefaultEventId(operation.event?.id)) {
      return { accepted: false, reason: "reserved-event-id" };
    }

    if (isEventUpsert(operation) && !sanitizeUserTimelineEvent(operation.event).ok) {
      return { accepted: false, reason: "malformed-event" };
    }

    const operationResult = sanitizeEventOperation(operation);
    if (!operationResult.ok) {
      return { accepted: false, reason: "malformed-operation" };
    }
    const sanitizedOperation = operationResult.value;
    if (room.seenOperationIds.has(sanitizedOperation.opId)) {
      return { accepted: false, reason: "duplicate-operation" };
    }

    const eventId = sanitizedOperation.type === "event-upsert" ? sanitizedOperation.event.id : sanitizedOperation.eventId;
    const current = room.records.get(eventId);
    room.seenOperationIds.add(sanitizedOperation.opId);

    if (!operationWins(sanitizedOperation, current)) {
      return { accepted: false, reason: "stale-operation" };
    }

    if (sanitizedOperation.type === "event-upsert") {
      const activeEventCount = this.#activeEventCount(room);
      if ((!current || current.deleted) && activeEventCount >= COLLABORATION_EVENT_LIMITS.maxEvents) {
        return { accepted: false, reason: "event-limit" };
      }
      room.records.set(eventId, {
        event: cloneEvent(sanitizedOperation.event),
        updatedAt: sanitizedOperation.updatedAt,
        clientId: sanitizedOperation.clientId,
        deleted: false
      });
    } else {
      room.records.set(eventId, {
        updatedAt: sanitizedOperation.updatedAt,
        clientId: sanitizedOperation.clientId,
        deleted: true
      });
    }

    room.lastActiveAt = this.#now();
    return { accepted: true, snapshot: this.getSnapshot(room.code) };
  }

  endRoom(code, session) {
    const room = this.#getActiveRoom(code);
    if (session.role !== "teacher" || session.teacherToken !== room.teacherToken) {
      return { ended: false, reason: "teacher-only" };
    }

    this.#rooms.delete(room.code);
    return { ended: true };
  }

  getSnapshot(code) {
    const room = this.#getActiveRoom(code);
    const events = [...room.records.values()]
      .filter((record) => !record.deleted && record.event)
      .map((record) => cloneEvent(record.event))
      .sort(compareEvents);

    return { code: room.code, events, presence: room.members.size };
  }

  expireIdleRooms() {
    const now = this.#now();
    const expiredCodes = [];
    for (const [code, room] of this.#rooms) {
      if (this.#isExpired(room, now)) {
        this.#rooms.delete(code);
        expiredCodes.push(code);
      }
    }
    return expiredCodes;
  }

  #sanitizeEvents(events) {
    const result = sanitizeEventList(events);
    if (!result.ok) {
      throw new RoomStoreError(result.message);
    }
    return result.value;
  }

  #getActiveRoom(code) {
    const normalizedCode = normalizeRoomCode(code);
    const room = this.#rooms.get(normalizedCode);
    if (!room || this.#isExpired(room)) {
      throw new RoomStoreError("찾을 수 없거나 만료된 방입니다.");
    }
    return room;
  }

  #isExpired(room, now = this.#now()) {
    return now - room.lastActiveAt >= ROOM_IDLE_TTL_MS;
  }

  #createUniqueCode() {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const code = normalizeRoomCode(this.#codeGenerator());
      if (isRoomCode(code) && !this.#rooms.has(code)) {
        return code;
      }
    }
    throw new RoomStoreError("새 방 코드를 만들지 못했습니다.");
  }

  #activeEventCount(room) {
    return [...room.records.values()].filter((record) => !record.deleted).length;
  }

  #session(room, role, memberId, includeTeacherToken) {
    const snapshot = this.getSnapshot(room.code);
    return {
      ...snapshot,
      role,
      memberId,
      ...(includeTeacherToken ? { teacherToken: room.teacherToken } : {})
    };
  }
}

function isEventUpsert(operation) {
  return typeof operation === "object" && operation !== null && operation.type === "event-upsert";
}

function cloneEvent(event) {
  return { ...event };
}

function compareEvents(left, right) {
  return left.year - right.year || left.title.localeCompare(right.title, "ko") || left.id.localeCompare(right.id);
}
