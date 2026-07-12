import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";
import { COLLABORATION_EVENT_LIMITS } from "../shared/eventPolicy.mjs";
import { RoomStore, RoomStoreError } from "./roomStore.mjs";

const DEFAULT_PORT = 8787;
const DEFAULT_EXPIRY_CHECK_INTERVAL_MS = 1_000;

export function createCollaborationServer({
  port = DEFAULT_PORT,
  host = "127.0.0.1",
  roomStore = new RoomStore(),
  expiryCheckIntervalMs = DEFAULT_EXPIRY_CHECK_INTERVAL_MS
} = {}) {
  let webSocketServer = null;
  let activePort = null;
  let expiryTimer = null;
  const connections = new Map();

  return {
    get port() {
      return activePort;
    },

    get connectionCount() {
      return connections.size;
    },

    async start() {
      if (webSocketServer) {
        return;
      }
      webSocketServer = new WebSocketServer({ port, host });
      await new Promise((resolve, reject) => {
        webSocketServer.once("listening", resolve);
        webSocketServer.once("error", reject);
      });
      const address = webSocketServer.address();
      activePort = typeof address === "object" && address ? address.port : port;
      expiryTimer = setInterval(expireRoomsAndCloseConnections, expiryCheckIntervalMs);
      expiryTimer.unref?.();
      webSocketServer.on("connection", (socket) => {
        const context = { socket, session: null };
        connections.set(socket, context);
        socket.on("message", (data) => handleMessage(context, data));
        socket.on("close", () => leaveConnection(context, false));
      });
    },

    async stop() {
      if (!webSocketServer) {
        return;
      }
      for (const connection of connections.values()) {
        connection.socket.terminate();
      }
      connections.clear();
      const serverToClose = webSocketServer;
      webSocketServer = null;
      activePort = null;
      if (expiryTimer) {
        clearInterval(expiryTimer);
        expiryTimer = null;
      }
      await new Promise((resolve) => serverToClose.close(resolve));
    }
  };

  function handleMessage(context, data) {
    if (!connections.has(context.socket)) {
      return;
    }
    expireRoomsAndCloseConnections();
    if (!connections.has(context.socket)) {
      return;
    }

    const message = parseMessage(data);
    if (!message) {
      send(context.socket, { type: "error", message: "올바르지 않은 협업 요청입니다." });
      return;
    }

    try {
      if (message.type === "create-room") {
        if (context.session) {
          send(context.socket, { type: "error", message: "이미 협업방에 참여 중입니다." });
          return;
        }
        const creation = roomStore.createRoomWithExpiry(message.initialEvents);
        for (const code of creation.expiredCodes) {
          closeRoomConnections(code);
        }
        if (!connections.has(context.socket)) {
          return;
        }
        context.session = creation.session;
        send(context.socket, { type: "room-session", session: publicSession(context.session) });
        return;
      }

      if (message.type === "join-room") {
        if (context.session) {
          send(context.socket, { type: "error", message: "이미 협업방에 참여 중입니다." });
          return;
        }
        context.session = roomStore.joinRoom(message.code, message.teacherToken);
        send(context.socket, { type: "room-session", session: publicSession(context.session) });
        broadcastPresence(context.session.code);
        return;
      }

      if (message.type === "leave-room") {
        leaveConnection(context, true);
        return;
      }

      if (!context.session) {
        send(context.socket, { type: "error", message: "먼저 협업방에 참여해 주세요." });
        return;
      }

      if (message.type === "event-operation") {
        const result = roomStore.applyOperation(context.session.code, context.session, message.operation);
        if (!result.accepted) {
          sendOperationRejection(context, result.reason);
          return;
        }
        broadcastSnapshot(context.session.code, result.snapshot);
        return;
      }

      if (message.type === "end-room") {
        const result = roomStore.endRoom(context.session.code, context.session);
        if (!result.ended) {
          send(context.socket, { type: "error", message: "방 종료는 교사만 할 수 있습니다." });
          return;
        }
        closeRoomConnections(context.session.code);
        return;
      }

      send(context.socket, { type: "error", message: "올바르지 않은 협업 요청입니다." });
    } catch (error) {
      const messageText = error instanceof RoomStoreError ? error.message : "협업방을 처리하지 못했습니다.";
      send(context.socket, { type: "error", message: messageText });
    }
  }

  function leaveConnection(context, closeSocket) {
    expireRoomsAndCloseConnections();
    if (!connections.has(context.socket)) {
      return;
    }
    if (!context.session) {
      finalizeConnectionLeave(context, closeSocket);
      return;
    }
    const { code } = context.session;
    try {
      if (context.session.role === "teacher") {
        const result = roomStore.endRoom(code, context.session);
        if (result.ended) {
          closeRoomConnections(code);
          return;
        }
      }
      roomStore.leaveRoom(code, context.session);
      broadcastPresence(code);
    } catch {
      // The teacher may already have ended this ephemeral room.
    }
    finalizeConnectionLeave(context, closeSocket);
  }

  function finalizeConnectionLeave(context, closeSocket) {
    context.session = null;
    if (closeSocket && context.socket.readyState === context.socket.OPEN) {
      context.socket.close(1000, "left-room");
    }
    connections.delete(context.socket);
  }

  function broadcastSnapshot(code, snapshot) {
    broadcast(code, { type: "snapshot", events: snapshot.events, presence: snapshot.presence });
  }

  function sendOperationRejection(context, reason) {
    try {
      const snapshot = roomStore.getSnapshot(context.session.code);
      send(context.socket, { type: "snapshot", events: snapshot.events, presence: snapshot.presence });
      send(context.socket, {
        type: "error",
        message: operationRejectionMessage(reason)
      });
    } catch {
      send(context.socket, { type: "error", message: "협업방이 종료되었거나 만료되었습니다." });
    }
  }

  function broadcastPresence(code) {
    try {
      broadcast(code, { type: "presence", presence: roomStore.getSnapshot(code).presence });
    } catch {
      // An ended or expired room has no recipients to update.
    }
  }

  function expireRoomsAndCloseConnections() {
    for (const code of roomStore.expireIdleRooms()) {
      closeRoomConnections(code);
    }
  }

  function closeRoomConnections(code) {
    for (const [socket, context] of connections) {
      if (context.session?.code === code) {
        send(socket, { type: "room-ended" });
        context.session = null;
        connections.delete(socket);
        socket.close(1000, "room-ended");
      }
    }
  }

  function broadcast(code, message) {
    for (const context of connections.values()) {
      if (context.session?.code === code) {
        send(context.socket, message);
      }
    }
  }
}

function operationRejectionMessage(reason) {
  if (reason === "reserved-event-id") {
    return "기본 사건 ID는 협업 사건에 사용할 수 없습니다. 최신 연표로 되돌렸습니다.";
  }
  if (reason === "malformed-event") {
    return "사건 데이터 형식이 올바르지 않아 변경을 적용하지 못했습니다. 최신 연표로 되돌렸습니다.";
  }
  if (reason === "malformed-operation") {
    return "협업 작업 형식이 올바르지 않아 변경을 적용하지 못했습니다. 최신 연표로 되돌렸습니다.";
  }
  if (reason === "event-limit") {
    return `협업 연표에는 사건을 ${COLLABORATION_EVENT_LIMITS.maxEvents}개까지만 추가할 수 있습니다. 최신 연표로 되돌렸습니다.`;
  }
  if (reason === "duplicate-operation") {
    return "이미 처리한 협업 변경입니다. 최신 연표로 되돌렸습니다.";
  }
  if (reason === "stale-operation") {
    return "더 최신인 협업 변경이 이미 적용되었습니다. 최신 연표로 되돌렸습니다.";
  }
  if (reason === "unauthorized") {
    return "이 협업방에서 변경할 권한이 없습니다. 최신 연표로 되돌렸습니다.";
  }
  return "협업 변경을 적용하지 못했습니다. 최신 연표로 되돌렸습니다.";
}

function publicSession(session) {
  return {
    code: session.code,
    role: session.role,
    events: session.events,
    presence: session.presence,
    ...(session.teacherToken ? { teacherToken: session.teacherToken } : {})
  };
}

function parseMessage(data) {
  try {
    const value = JSON.parse(data.toString());
    return typeof value === "object" && value !== null && typeof value.type === "string" ? value : null;
  } catch {
    return null;
  }
}

function send(socket, message) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = createCollaborationServer({ port: Number(process.env.PORT) || DEFAULT_PORT, host: process.env.HOST || "0.0.0.0" });
  server.start().then(() => {
    console.log(`Collaboration server listening on ws://127.0.0.1:${server.port}`);
  });

  const stop = async () => {
    await server.stop();
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
