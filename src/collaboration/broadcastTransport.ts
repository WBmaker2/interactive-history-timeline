import type { UserTimelineEvent } from "../types";
import {
  createClientId,
  isRoomCode,
  normalizeRoomCode,
  type EventOperation,
  type RoomSession,
  type ServerMessage,
  validateEventOperation,
  validateRoomEvents
} from "./protocol";
import type { CollaborationTransport } from "./transport";

type BroadcastChannelLike = {
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  postMessage(data: unknown): void;
  close(): void;
};

type BroadcastChannelConstructor = new (name: string) => BroadcastChannelLike;

type BroadcastTransportOptions = {
  BroadcastChannel?: BroadcastChannelConstructor;
  clientId?: string;
  codeGenerator?: () => string;
  joinTimeoutMs?: number;
};

type EventRecord = {
  event?: UserTimelineEvent;
  updatedAt: number;
  clientId: string;
  deleted: boolean;
};

type WireMessage =
  | { type: "join-request"; clientId: string }
  | { type: "room-session"; targetId: string; session: Omit<RoomSession, "role" | "teacherToken"> }
  | { type: "event-operation"; operation: EventOperation }
  | { type: "snapshot"; events: UserTimelineEvent[]; presence: number }
  | { type: "presence"; presence: number }
  | { type: "leave"; clientId: string }
  | { type: "room-ended" };

const DEFAULT_JOIN_TIMEOUT_MS = 4_000;

export function createBroadcastTransport(options: BroadcastTransportOptions = {}): CollaborationTransport {
  const BroadcastChannelConstructor = options.BroadcastChannel ?? globalThis.BroadcastChannel;
  const clientId = options.clientId ?? createClientId();
  const codeGenerator = options.codeGenerator ?? generateRoomCode;
  const joinTimeoutMs = options.joinTimeoutMs ?? DEFAULT_JOIN_TIMEOUT_MS;
  const listeners = new Set<(message: ServerMessage) => void>();
  let channel: BroadcastChannelLike | null = null;
  let roomSession: RoomSession | null = null;
  let records = new Map<string, EventRecord>();
  let seenOperationIds = new Set<string>();
  let studentIds = new Set<string>();
  let pendingJoin: { resolve: (session: RoomSession) => void; reject: (error: Error) => void; timeout: number } | null = null;

  if (!BroadcastChannelConstructor) {
    throw new Error("BroadcastChannel을 사용할 수 없습니다.");
  }

  const onMessage = (event: MessageEvent) => {
    const message = event.data as WireMessage;
    if (!message || typeof message !== "object" || !("type" in message)) {
      return;
    }

    if (message.type === "join-request" && roomSession?.role === "teacher") {
      studentIds.add(message.clientId);
      const presence = studentIds.size + 1;
      channel?.postMessage({
        type: "room-session",
        targetId: message.clientId,
        session: { code: roomSession.code, events: snapshotEvents(), presence }
      } satisfies WireMessage);
      emit({ type: "presence", presence });
      channel?.postMessage({ type: "presence", presence } satisfies WireMessage);
      return;
    }

    if (message.type === "room-session" && message.targetId === clientId && !roomSession && pendingJoin) {
      const session: RoomSession = { ...message.session, role: "student" };
      const pending = pendingJoin;
      roomSession = session;
      replaceRecords(session.events);
      clearPendingJoin();
      emit({ type: "room-session", session });
      pending.resolve(session);
      return;
    }

    if (message.type === "event-operation" && roomSession?.role === "teacher") {
      if (applyOperation(message.operation)) {
        const snapshot = { type: "snapshot" as const, events: snapshotEvents(), presence: studentIds.size + 1 };
        emit(snapshot);
        channel?.postMessage(snapshot);
      }
      return;
    }

    if (message.type === "snapshot" && roomSession) {
      roomSession = { ...roomSession, events: message.events, presence: message.presence };
      replaceRecords(message.events);
      emit(message);
      return;
    }

    if (message.type === "presence" && roomSession) {
      roomSession = { ...roomSession, presence: message.presence };
      emit(message);
      return;
    }

    if (message.type === "leave" && roomSession?.role === "teacher") {
      studentIds.delete(message.clientId);
      const presence = studentIds.size + 1;
      emit({ type: "presence", presence });
      channel?.postMessage({ type: "presence", presence } satisfies WireMessage);
      return;
    }

    if (message.type === "room-ended") {
      emit({ type: "room-ended" });
      cleanup(false);
    }
  };

  return {
    async createRoom(initialEvents) {
      const validationMessage = validateRoomEvents(initialEvents);
      if (validationMessage) {
        throw new Error(validationMessage);
      }
      if (roomSession) {
        throw new Error("이미 협업방에 참여 중입니다.");
      }

      const code = normalizeRoomCode(codeGenerator());
      if (!isRoomCode(code)) {
        throw new Error("방 코드는 6자리 영문 또는 숫자여야 합니다.");
      }
      openChannel(code);
      roomSession = { code, role: "teacher", events: cloneEvents(initialEvents), presence: 1, teacherToken: createClientId() };
      replaceRecords(initialEvents);
      studentIds = new Set();
      return roomSession;
    },

    joinRoom(code) {
      const normalizedCode = normalizeRoomCode(code);
      if (!isRoomCode(normalizedCode)) {
        return Promise.reject(new Error("방 코드는 6자리 영문 또는 숫자로 입력해 주세요."));
      }
      if (roomSession) {
        return Promise.reject(new Error("이미 협업방에 참여 중입니다."));
      }

      openChannel(normalizedCode);
      return new Promise<RoomSession>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          cleanup(false);
          reject(new Error("방을 찾지 못했습니다. 코드를 확인해 주세요."));
        }, joinTimeoutMs);
        pendingJoin = { resolve, reject, timeout };
        channel?.postMessage({ type: "join-request", clientId } satisfies WireMessage);
      });
    },

    publish(operation) {
      if (!roomSession) {
        emit({ type: "error", message: "먼저 협업방에 참여해 주세요." });
        return;
      }
      if (validateEventOperation(operation)) {
        emit({ type: "error", message: "올바르지 않은 협업 작업입니다." });
        return;
      }

      if (roomSession.role === "teacher") {
        if (applyOperation(operation)) {
          const snapshot = { type: "snapshot" as const, events: snapshotEvents(), presence: studentIds.size + 1 };
          emit(snapshot);
          channel?.postMessage(snapshot);
        }
      } else {
        channel?.postMessage({ type: "event-operation", operation } satisfies WireMessage);
      }
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    endRoom() {
      if (roomSession?.role !== "teacher") {
        emit({ type: "error", message: "방 종료는 교사만 할 수 있습니다." });
        return;
      }
      channel?.postMessage({ type: "room-ended" } satisfies WireMessage);
      emit({ type: "room-ended" });
      cleanup(false);
    },

    leave() {
      if (!roomSession) {
        cleanup(false);
        return;
      }
      if (roomSession.role === "teacher") {
        this.endRoom();
        return;
      }
      channel?.postMessage({ type: "leave", clientId } satisfies WireMessage);
      cleanup(false);
    }
  };

  function openChannel(code: string) {
    channel = new BroadcastChannelConstructor(`history-timeline-room:${code}`);
    channel.addEventListener("message", onMessage);
  }

  function emit(message: ServerMessage) {
    listeners.forEach((listener) => listener(message));
  }

  function clearPendingJoin() {
    if (!pendingJoin) {
      return;
    }
    window.clearTimeout(pendingJoin.timeout);
    pendingJoin = null;
  }

  function cleanup(rejectPending: boolean) {
    if (pendingJoin) {
      window.clearTimeout(pendingJoin.timeout);
      const pending = pendingJoin;
      pendingJoin = null;
      if (rejectPending) {
        pending.reject(new Error("협업방 참여를 취소했습니다."));
      }
    }
    channel?.removeEventListener("message", onMessage);
    channel?.close();
    channel = null;
    roomSession = null;
    records = new Map();
    seenOperationIds = new Set();
    studentIds = new Set();
  }

  function replaceRecords(events: UserTimelineEvent[]) {
    records = new Map(events.map((event) => [event.id, { event: cloneEvent(event), updatedAt: 0, clientId: "", deleted: false }]));
    seenOperationIds = new Set();
  }

  function applyOperation(operation: EventOperation): boolean {
    if (seenOperationIds.has(operation.opId)) {
      return false;
    }
    seenOperationIds.add(operation.opId);
    const eventId = operation.type === "event-upsert" ? operation.event.id : operation.eventId;
    const current = records.get(eventId);
    if (current && (operation.updatedAt < current.updatedAt || (operation.updatedAt === current.updatedAt && operation.clientId <= current.clientId))) {
      return false;
    }
    if (operation.type === "event-upsert") {
      records.set(eventId, { event: cloneEvent(operation.event), updatedAt: operation.updatedAt, clientId: operation.clientId, deleted: false });
    } else {
      records.set(eventId, { updatedAt: operation.updatedAt, clientId: operation.clientId, deleted: true });
    }
    return true;
  }

  function snapshotEvents(): UserTimelineEvent[] {
    return [...records.values()]
      .filter((record): record is EventRecord & { event: UserTimelineEvent } => !record.deleted && Boolean(record.event))
      .map((record) => cloneEvent(record.event))
      .sort((left, right) => left.year - right.year || left.title.localeCompare(right.title, "ko") || left.id.localeCompare(right.id));
  }
}

function cloneEvent(event: UserTimelineEvent): UserTimelineEvent {
  return { ...event };
}

function cloneEvents(events: UserTimelineEvent[]): UserTimelineEvent[] {
  return events.map(cloneEvent);
}

function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}
