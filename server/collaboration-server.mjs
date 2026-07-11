import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";
import { RoomStore, RoomStoreError } from "./roomStore.mjs";

const DEFAULT_PORT = 8787;

export function createCollaborationServer({ port = DEFAULT_PORT, host = "127.0.0.1", roomStore = new RoomStore() } = {}) {
  let webSocketServer = null;
  let activePort = null;
  let expiryTimer = null;
  const connections = new Map();

  return {
    get port() {
      return activePort;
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
      expiryTimer = setInterval(() => roomStore.expireIdleRooms(), 60 * 60 * 1000);
      expiryTimer.unref?.();
      webSocketServer.on("connection", (socket) => {
        const context = { socket, session: null };
        connections.set(socket, context);
        socket.on("message", (data) => handleMessage(context, data));
        socket.on("close", () => leaveConnection(context));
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
        context.session = roomStore.createRoom(message.initialEvents);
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
        leaveConnection(context);
        return;
      }

      if (!context.session) {
        send(context.socket, { type: "error", message: "먼저 협업방에 참여해 주세요." });
        return;
      }

      if (message.type === "event-operation") {
        const result = roomStore.applyOperation(context.session.code, context.session, message.operation);
        if (!result.accepted) {
          if (result.reason === "invalid-operation") {
            send(context.socket, { type: "error", message: "올바르지 않은 협업 작업입니다." });
          }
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
        broadcastRoomEnded(context.session.code);
        return;
      }

      send(context.socket, { type: "error", message: "올바르지 않은 협업 요청입니다." });
    } catch (error) {
      const messageText = error instanceof RoomStoreError ? error.message : "협업방을 처리하지 못했습니다.";
      send(context.socket, { type: "error", message: messageText });
    }
  }

  function leaveConnection(context) {
    if (!context.session) {
      connections.delete(context.socket);
      return;
    }
    const { code } = context.session;
    try {
      roomStore.leaveRoom(code, context.session);
      broadcastPresence(code);
    } catch {
      // The teacher may already have ended this ephemeral room.
    }
    context.session = null;
    connections.delete(context.socket);
  }

  function broadcastSnapshot(code, snapshot) {
    broadcast(code, { type: "snapshot", events: snapshot.events, presence: snapshot.presence });
  }

  function broadcastPresence(code) {
    try {
      broadcast(code, { type: "presence", presence: roomStore.getSnapshot(code).presence });
    } catch {
      // An ended or expired room has no recipients to update.
    }
  }

  function broadcastRoomEnded(code) {
    for (const context of connections.values()) {
      if (context.session?.code === code) {
        send(context.socket, { type: "room-ended" });
        context.session = null;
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
