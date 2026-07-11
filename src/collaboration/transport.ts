import type { EventOperation, RoomSession, ServerMessage } from "./protocol";
import { createBroadcastTransport } from "./broadcastTransport";
import { createWebSocketTransport } from "./webSocketTransport";

export interface CollaborationTransport {
  createRoom(initialEvents: RoomSession["events"]): Promise<RoomSession>;
  joinRoom(code: string): Promise<RoomSession>;
  publish(operation: EventOperation): void;
  subscribe(listener: (message: ServerMessage) => void): () => void;
  endRoom(): void;
  leave(): void;
}

export function isWebSocketCollaborationConfigured(): boolean {
  return Boolean(import.meta.env.VITE_COLLAB_WS_URL?.trim());
}

export function createCollaborationTransport(): CollaborationTransport {
  const endpoint = import.meta.env.VITE_COLLAB_WS_URL?.trim();
  return endpoint ? createWebSocketTransport(endpoint) : createBroadcastTransport();
}
