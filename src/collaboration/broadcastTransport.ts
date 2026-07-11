import type { UserTimelineEvent } from "../types";
import {
  COLLABORATION_EVENT_LIMITS,
  createClientId,
  generateRoomCode,
  isRoomCode,
  normalizeRoomCode,
  type EventOperation,
  type RoomSession,
  type ServerMessage,
  sanitizeEventOperation,
  sanitizeRoomEvents,
  validateEventOperation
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
  | { type: "event-operation"; senderId: string; operation: EventOperation }
  | { type: "snapshot"; events: UserTimelineEvent[]; presence: number; targetId?: string }
  | { type: "snapshot-request"; clientId: string }
  | { type: "operation-error"; targetId: string; message: string }
  | { type: "presence"; presence: number }
  | { type: "leave"; clientId: string }
  | { type: "room-ended" };

const DEFAULT_JOIN_TIMEOUT_MS = 4_000;
const REJECTION_SUFFIX = "최신 연표로 되돌렸습니다.";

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
      const pending = pendingJoin;
      const eventResult = sanitizeRoomEvents(message.session.events);
      if (!eventResult.ok || !isValidPresence(message.session.presence)) {
        cleanup(false);
        const error = new Error("올바르지 않은 협업 스냅샷을 받았습니다.");
        emit({ type: "error", message: error.message });
        pending.reject(error);
        return;
      }
      const session: RoomSession = { ...message.session, events: eventResult.value, role: "student" };
      roomSession = session;
      replaceRecords(session.events);
      clearPendingJoin();
      emit({ type: "room-session", session });
      pending.resolve(session);
      return;
    }

    if (message.type === "event-operation" && roomSession?.role === "teacher") {
      const result = applyOperation(message.operation);
      if (result.accepted) {
        const snapshot = { type: "snapshot" as const, events: snapshotEvents(), presence: studentIds.size + 1 };
        emit(snapshot);
        channel?.postMessage(snapshot);
      } else {
        sendOperationRejection(message.senderId, result.message);
      }
      return;
    }

    if (message.type === "snapshot" && roomSession && (!message.targetId || message.targetId === clientId)) {
      if (roomSession.role === "teacher") {
        return;
      }
      const eventResult = sanitizeRoomEvents(message.events);
      if (!eventResult.ok || !isValidPresence(message.presence)) {
        emit({ type: "error", message: "올바르지 않은 스냅샷을 거부하고 최신 연표를 다시 요청했습니다." });
        channel?.postMessage({ type: "snapshot-request", clientId } satisfies WireMessage);
        return;
      }
      const snapshot = { type: "snapshot" as const, events: eventResult.value, presence: message.presence };
      roomSession = { ...roomSession, events: snapshot.events, presence: snapshot.presence };
      replaceRecords(snapshot.events);
      emit(snapshot);
      return;
    }

    if (message.type === "snapshot-request" && roomSession?.role === "teacher") {
      sendAuthoritativeSnapshot(message.clientId);
      return;
    }

    if (message.type === "operation-error" && message.targetId === clientId && roomSession) {
      emit({ type: "error", message: message.message });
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
      const eventResult = sanitizeRoomEvents(initialEvents);
      if (!eventResult.ok) {
        throw new Error(eventResult.message);
      }
      if (roomSession) {
        throw new Error("이미 협업방에 참여 중입니다.");
      }

      const code = normalizeRoomCode(codeGenerator());
      if (!isRoomCode(code)) {
        throw new Error("방 코드는 6자리 영문 또는 숫자여야 합니다.");
      }
      openChannel(code);
      roomSession = { code, role: "teacher", events: cloneEvents(eventResult.value), presence: 1, teacherToken: createClientId() };
      replaceRecords(eventResult.value);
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
        emitLocalRejection("올바르지 않은 협업 작업입니다.");
        return;
      }

      if (roomSession.role === "teacher") {
        const result = applyOperation(operation);
        if (result.accepted) {
          const snapshot = { type: "snapshot" as const, events: snapshotEvents(), presence: studentIds.size + 1 };
          emit(snapshot);
          channel?.postMessage(snapshot);
        } else {
          emitLocalRejection(result.message);
        }
      } else {
        const result = prepareOperation(operation);
        if (!result.ok) {
          emitLocalRejection(result.message);
          return;
        }
        channel?.postMessage({ type: "event-operation", senderId: clientId, operation: result.value } satisfies WireMessage);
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

  function prepareOperation(operation: EventOperation): { ok: true; value: EventOperation } | { ok: false; message: string } {
    const result = sanitizeEventOperation(operation);
    if (!result.ok) {
      return result;
    }

    const sanitizedOperation = result.value;
    const eventId = sanitizedOperation.type === "event-upsert" ? sanitizedOperation.event.id : sanitizedOperation.eventId;
    const current = records.get(eventId);
    if (
      sanitizedOperation.type === "event-upsert" &&
      (!current || current.deleted) &&
      activeEventCount() >= COLLABORATION_EVENT_LIMITS.maxEvents
    ) {
      return { ok: false, message: `협업 연표에는 사건을 ${COLLABORATION_EVENT_LIMITS.maxEvents}개까지만 추가할 수 있습니다.` };
    }

    return { ok: true, value: sanitizedOperation };
  }

  function applyOperation(operation: EventOperation): { accepted: true } | { accepted: false; message: string } {
    const prepared = prepareOperation(operation);
    if (!prepared.ok) {
      return { accepted: false, message: prepared.message };
    }
    const sanitizedOperation = prepared.value;
    if (seenOperationIds.has(sanitizedOperation.opId)) {
      return { accepted: false, message: "이미 처리한 협업 작업입니다." };
    }
    seenOperationIds.add(sanitizedOperation.opId);
    const eventId = sanitizedOperation.type === "event-upsert" ? sanitizedOperation.event.id : sanitizedOperation.eventId;
    const current = records.get(eventId);
    if (
      current &&
      (sanitizedOperation.updatedAt < current.updatedAt ||
        (sanitizedOperation.updatedAt === current.updatedAt && sanitizedOperation.clientId <= current.clientId))
    ) {
      return { accepted: false, message: "더 최신인 협업 변경이 이미 적용되었습니다." };
    }
    if (sanitizedOperation.type === "event-upsert") {
      records.set(eventId, {
        event: cloneEvent(sanitizedOperation.event),
        updatedAt: sanitizedOperation.updatedAt,
        clientId: sanitizedOperation.clientId,
        deleted: false
      });
    } else {
      records.set(eventId, {
        updatedAt: sanitizedOperation.updatedAt,
        clientId: sanitizedOperation.clientId,
        deleted: true
      });
    }
    return { accepted: true };
  }

  function activeEventCount(): number {
    return [...records.values()].filter((record) => !record.deleted).length;
  }

  function authoritativeSnapshot(): Extract<ServerMessage, { type: "snapshot" }> {
    return {
      type: "snapshot",
      events: snapshotEvents(),
      presence: roomSession?.role === "teacher" ? studentIds.size + 1 : roomSession?.presence ?? 1
    };
  }

  function emitLocalRejection(message: string) {
    emit(authoritativeSnapshot());
    emit({ type: "error", message: `${message} ${REJECTION_SUFFIX}` });
  }

  function sendAuthoritativeSnapshot(targetId: string) {
    const snapshot = authoritativeSnapshot();
    channel?.postMessage({ ...snapshot, targetId } satisfies WireMessage);
  }

  function sendOperationRejection(targetId: string, message: string) {
    sendAuthoritativeSnapshot(targetId);
    channel?.postMessage({
      type: "operation-error",
      targetId,
      message: `${message} ${REJECTION_SUFFIX}`
    } satisfies WireMessage);
  }

  function snapshotEvents(): UserTimelineEvent[] {
    return [...records.values()]
      .filter((record): record is EventRecord & { event: UserTimelineEvent } => !record.deleted && Boolean(record.event))
      .map((record) => cloneEvent(record.event))
      .sort((left, right) => left.year - right.year || left.title.localeCompare(right.title, "ko") || left.id.localeCompare(right.id));
  }
}

function isValidPresence(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

function cloneEvent(event: UserTimelineEvent): UserTimelineEvent {
  return { ...event };
}

function cloneEvents(events: UserTimelineEvent[]): UserTimelineEvent[] {
  return events.map(cloneEvent);
}
