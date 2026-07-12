import type { EventOperation, RoomSession, ServerMessage } from "./protocol";
import {
  COLLABORATION_SERVER_PROTOCOL_ERROR,
  isRoomCode,
  normalizeRoomCode,
  sanitizeEventOperation,
  sanitizeInboundServerMessage,
  sanitizeRoomEvents
} from "./protocol";
import type { CollaborationTransport } from "./transport";

type WebSocketLike = {
  readyState: number;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  send(data: string): void;
  close(): void;
};

type WebSocketConstructor = new (url: string) => WebSocketLike;

type WebSocketTransportOptions = {
  WebSocket?: WebSocketConstructor;
};

type PendingRequest = {
  resolve: (session: RoomSession) => void;
  reject: (error: Error) => void;
};

export function createWebSocketTransport(endpoint: string, options: WebSocketTransportOptions = {}): CollaborationTransport {
  const WebSocketConstructor = options.WebSocket ?? globalThis.WebSocket;
  const listeners = new Set<(message: ServerMessage) => void>();
  let socket: WebSocketLike | null = null;
  let roomSession: RoomSession | null = null;
  let pendingRequest: PendingRequest | null = null;
  let intentionallyClosed = false;

  if (!WebSocketConstructor) {
    throw new Error("WebSocket을 사용할 수 없습니다.");
  }

  return {
    createRoom(initialEvents) {
      const eventResult = sanitizeRoomEvents(initialEvents);
      if (!eventResult.ok) {
        return Promise.reject(new Error(eventResult.message));
      }
      return connect({ type: "create-room", initialEvents: eventResult.value });
    },

    joinRoom(code) {
      const normalizedCode = normalizeRoomCode(code);
      if (!isRoomCode(normalizedCode)) {
        return Promise.reject(new Error("방 코드는 6자리 영문 또는 숫자로 입력해 주세요."));
      }
      return connect({ type: "join-room", code: normalizedCode });
    },

    publish(operation) {
      if (!roomSession) {
        emit({ type: "error", message: "먼저 협업방에 참여해 주세요." });
        return;
      }
      const operationResult = sanitizeEventOperation(operation);
      if (!operationResult.ok) {
        emitRejection(operationResult.message);
        return;
      }
      send({ type: "event-operation", operation: operationResult.value });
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
      send({ type: "end-room" });
    },

    leave() {
      intentionallyClosed = true;
      send({ type: roomSession?.role === "teacher" ? "end-room" : "leave-room" });
      socket?.close();
      socket = null;
      roomSession = null;
    }
  };

  function connect(request: unknown): Promise<RoomSession> {
    if (socket || pendingRequest || roomSession) {
      return Promise.reject(new Error("이미 협업방에 참여 중입니다."));
    }

    intentionallyClosed = false;
    socket = new WebSocketConstructor(endpoint);
    socket.addEventListener("open", () => send(request));
    socket.addEventListener("message", receiveMessage);
    socket.addEventListener("error", handleSocketError);
    socket.addEventListener("close", handleSocketClose);

    return new Promise<RoomSession>((resolve, reject) => {
      pendingRequest = { resolve, reject };
    });
  }

  function receiveMessage(event: Event) {
    const data = (event as MessageEvent).data;
    let value: unknown;
    try {
      value = JSON.parse(typeof data === "string" ? data : String(data));
    } catch {
      handleProtocolError(COLLABORATION_SERVER_PROTOCOL_ERROR);
      return;
    }

    const result = sanitizeInboundServerMessage(value);
    if (!result.ok) {
      handleProtocolError(result.message);
      return;
    }
    const message = result.value;

    if (message.type === "room-session") {
      if (!pendingRequest || roomSession) {
        handleProtocolError(COLLABORATION_SERVER_PROTOCOL_ERROR);
        return;
      }
      roomSession = message.session;
      const pending = pendingRequest;
      pendingRequest = null;
      pending.resolve(message.session);
      emit(message);
      return;
    }
    if (message.type === "snapshot") {
      if (!roomSession) {
        handleProtocolError(COLLABORATION_SERVER_PROTOCOL_ERROR);
        return;
      }
      roomSession = { ...roomSession, events: message.events, presence: message.presence };
      emit(message);
      return;
    }
    if (message.type === "presence") {
      if (!roomSession) {
        handleProtocolError(COLLABORATION_SERVER_PROTOCOL_ERROR);
        return;
      }
      roomSession = { ...roomSession, presence: message.presence };
      emit(message);
      return;
    }
    if (message.type === "room-ended") {
      intentionallyClosed = true;
      roomSession = null;
      emit(message);
      return;
    }
    if (message.type === "error") {
      emit(message);
      if (pendingRequest) {
        rejectPendingAndClose(message.message);
      }
    }
  }

  function handleProtocolError(message: string) {
    emit({ type: "error", message });
    if (pendingRequest) {
      rejectPendingAndClose(message);
    }
  }

  function rejectPendingAndClose(message: string) {
    const pending = pendingRequest;
    pendingRequest = null;
    intentionallyClosed = true;
    pending?.reject(new Error(message));
    const socketToClose = socket;
    socket = null;
    roomSession = null;
    socketToClose?.close();
  }

  function handleSocketError() {
    if (pendingRequest) {
      const pending = pendingRequest;
      pendingRequest = null;
      pending.reject(new Error("협업 서버에 연결하지 못했습니다."));
    }
  }

  function handleSocketClose() {
    if (pendingRequest) {
      const pending = pendingRequest;
      pendingRequest = null;
      pending.reject(new Error("협업 서버 연결이 종료되었습니다."));
    }
    if (roomSession && !intentionallyClosed) {
      emit({ type: "connection-closed", message: "협업 서버 연결이 끊어졌습니다. 다시 연결해 주세요." });
    }
    roomSession = null;
    socket = null;
  }

  function send(message: unknown) {
    if (socket?.readyState === 1) {
      socket.send(JSON.stringify(message));
    }
  }

  function emit(message: ServerMessage) {
    listeners.forEach((listener) => listener(message));
  }

  function emitRejection(message: string) {
    if (roomSession) {
      emit({ type: "snapshot", events: roomSession.events.map((event) => ({ ...event })), presence: roomSession.presence });
    }
    emit({ type: "error", message: `${message} 최신 연표로 되돌렸습니다.` });
  }
}
