import { randomUUID } from "node:crypto";
import {
  COLLABORATION_EVENT_LIMITS,
  operationWins,
  validateEventList,
  validateEventOperation
} from "../shared/eventPolicy.mjs";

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

  createRoom(initialEvents) {
    this.expireIdleRooms();
    this.#assertEvents(initialEvents);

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

    return this.#session(room, "teacher", memberId, true);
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
      return { accepted: false, reason: "not-in-room" };
    }

    const validation = validateEventOperation(operation);
    if (!validation.ok) {
      return { accepted: false, reason: "invalid-operation" };
    }
    if (room.seenOperationIds.has(operation.opId)) {
      return { accepted: false, reason: "duplicate-operation" };
    }

    const eventId = operation.type === "event-upsert" ? operation.event.id : operation.eventId;
    const current = room.records.get(eventId);
    room.seenOperationIds.add(operation.opId);

    if (!operationWins(operation, current)) {
      return { accepted: false, reason: "stale-operation" };
    }

    if (operation.type === "event-upsert") {
      const activeEventCount = this.#activeEventCount(room);
      if ((!current || current.deleted) && activeEventCount >= COLLABORATION_EVENT_LIMITS.maxEvents) {
        return { accepted: false, reason: "invalid-operation" };
      }
      room.records.set(eventId, {
        event: cloneEvent(operation.event),
        updatedAt: operation.updatedAt,
        clientId: operation.clientId,
        deleted: false
      });
    } else {
      room.records.set(eventId, {
        updatedAt: operation.updatedAt,
        clientId: operation.clientId,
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
    for (const [code, room] of this.#rooms) {
      if (now - room.lastActiveAt > ROOM_IDLE_TTL_MS) {
        this.#rooms.delete(code);
      }
    }
  }

  #assertEvents(events) {
    const validation = validateEventList(events);
    if (!validation.ok) {
      throw new RoomStoreError(validation.message);
    }
  }

  #getActiveRoom(code) {
    this.expireIdleRooms();
    const normalizedCode = normalizeRoomCode(code);
    const room = this.#rooms.get(normalizedCode);
    if (!room) {
      throw new RoomStoreError("찾을 수 없거나 만료된 방입니다.");
    }
    return room;
  }

  #createUniqueCode() {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const code = normalizeRoomCode(this.#codeGenerator());
      if (/^[A-Z0-9]{6}$/.test(code) && !this.#rooms.has(code)) {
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

function normalizeRoomCode(code) {
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}

function generateRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function cloneEvent(event) {
  return { ...event };
}

function compareEvents(left, right) {
  return left.year - right.year || left.title.localeCompare(right.title, "ko") || left.id.localeCompare(right.id);
}
