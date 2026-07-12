import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { UserTimelineEvent } from "../types";
import { createClientId, createOperationId, type CollaborationRole, type CollaborationStatus, type RoomSession, type ServerMessage } from "./protocol";
import { createCollaborationTransport, type CollaborationTransport } from "./transport";

type CollaborationOptions = {
  userEvents: UserTimelineEvent[];
  setUserEvents: Dispatch<SetStateAction<UserTimelineEvent[]>>;
  onPersistenceRequest?: () => void;
  onInitialRoomReplace?: (events: UserTimelineEvent[]) => void;
  transportFactory?: () => CollaborationTransport;
  confirmReplace?: () => boolean;
};

export type CollaborationController = {
  roomCode: string | null;
  role: CollaborationRole | null;
  presence: number;
  status: CollaborationStatus;
  error: string | null;
  createRoom: () => Promise<boolean>;
  joinRoom: (code: string) => Promise<boolean>;
  leaveRoom: () => void;
  endRoom: () => void;
};

type CollaborationState = Pick<CollaborationController, "roomCode" | "role" | "presence" | "status" | "error">;

const IDLE_STATE: CollaborationState = {
  roomCode: null,
  role: null,
  presence: 0,
  status: "idle",
  error: null
};

export function useCollaboration({
  userEvents,
  setUserEvents,
  onPersistenceRequest,
  onInitialRoomReplace,
  transportFactory = createCollaborationTransport,
  confirmReplace = defaultConfirmReplace
}: CollaborationOptions): CollaborationController {
  const [state, setState] = useState<CollaborationState>(IDLE_STATE);
  const clientIdRef = useRef(createClientId());
  const userEventsRef = useRef(userEvents);
  userEventsRef.current = userEvents;
  const previousEventsRef = useRef(cloneEvents(userEvents));
  const applyingRemoteSnapshotRef = useRef(false);
  const transportRef = useRef<CollaborationTransport | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const onPersistenceRequestRef = useRef(onPersistenceRequest);
  onPersistenceRequestRef.current = onPersistenceRequest;
  const onInitialRoomReplaceRef = useRef(onInitialRoomReplace);
  onInitialRoomReplaceRef.current = onInitialRoomReplace;

  useEffect(() => {
    const previousEvents = previousEventsRef.current;
    previousEventsRef.current = cloneEvents(userEvents);

    if (applyingRemoteSnapshotRef.current) {
      applyingRemoteSnapshotRef.current = false;
      return;
    }

    if (state.status !== "connected" || !transportRef.current) {
      return;
    }

    const previousById = new Map(previousEvents.map((event) => [event.id, event]));
    const nextById = new Map(userEvents.map((event) => [event.id, event]));
    const updatedAt = Date.now();

    for (const event of previousEvents) {
      if (!nextById.has(event.id)) {
        transportRef.current.publish({
          type: "event-delete",
          opId: createOperationId(),
          clientId: clientIdRef.current,
          updatedAt,
          eventId: event.id
        });
      }
    }

    for (const event of userEvents) {
      if (!eventsMatch(previousById.get(event.id), event)) {
        transportRef.current.publish({
          type: "event-upsert",
          opId: createOperationId(),
          clientId: clientIdRef.current,
          updatedAt,
          event: cloneEvent(event)
        });
      }
    }
  }, [state.status, userEvents]);

  useEffect(() => {
    return () => detachTransport(true);
  }, []);

  async function createRoom(): Promise<boolean> {
    if (transportRef.current) {
      return false;
    }

    setState({ ...IDLE_STATE, status: "connecting" });
    try {
      const transport = attachTransport();
      const session = await transport.createRoom(userEvents);
      activateSession(session, false, false);
      return true;
    } catch (error) {
      detachTransport(true);
      setState({ ...IDLE_STATE, status: "error", error: toMessage(error) });
      return false;
    }
  }

  async function joinRoom(code: string): Promise<boolean> {
    if (transportRef.current) {
      return false;
    }
    if (userEvents.length > 0 && !confirmReplace()) {
      return false;
    }

    setState({ ...IDLE_STATE, status: "connecting" });
    try {
      const transport = attachTransport();
      const session = await transport.joinRoom(code);
      activateSession(session, true, true);
      return true;
    } catch (error) {
      detachTransport(true);
      setState({ ...IDLE_STATE, status: "error", error: toMessage(error) });
      return false;
    }
  }

  function leaveRoom() {
    detachTransport(true);
    setState(IDLE_STATE);
  }

  function endRoom() {
    transportRef.current?.endRoom();
  }

  function attachTransport(): CollaborationTransport {
    const transport = transportFactory();
    transportRef.current = transport;
    unsubscribeRef.current = transport.subscribe(handleServerMessage);
    return transport;
  }

  function detachTransport(leave: boolean) {
    const transport = transportRef.current;
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    transportRef.current = null;
    if (leave) {
      transport?.leave();
    }
  }

  function activateSession(session: RoomSession, replaceEvents: boolean, notifyInitialRoomReplace: boolean) {
    setState({
      roomCode: session.code,
      role: session.role,
      presence: session.presence,
      status: "connected",
      error: null
    });
    if (replaceEvents) {
      applyRemoteSnapshot(session.events);
      if (notifyInitialRoomReplace) {
        onInitialRoomReplaceRef.current?.(cloneEvents(session.events));
      }
    } else {
      previousEventsRef.current = cloneEvents(userEvents);
    }
  }

  function handleServerMessage(message: ServerMessage) {
    if (message.type === "room-session") {
      return;
    }
    if (message.type === "snapshot") {
      setState((current) => ({ ...current, presence: message.presence, status: "connected", error: null }));
      applyRemoteSnapshot(message.events);
      return;
    }
    if (message.type === "presence") {
      setState((current) => ({ ...current, presence: message.presence }));
      return;
    }
    if (message.type === "room-ended") {
      detachTransport(false);
      setState(IDLE_STATE);
      return;
    }
    if (message.type === "connection-closed") {
      detachTransport(false);
      setState({ ...IDLE_STATE, status: "error", error: message.message });
      return;
    }
    setState((current) => ({ ...current, error: message.message }));
  }

  function applyRemoteSnapshot(events: UserTimelineEvent[]) {
    if (eventsMatchList(userEventsRef.current, events)) {
      previousEventsRef.current = cloneEvents(events);
      return;
    }
    applyingRemoteSnapshotRef.current = true;
    previousEventsRef.current = cloneEvents(events);
    userEventsRef.current = cloneEvents(events);
    setUserEvents(cloneEvents(events));
    onPersistenceRequestRef.current?.();
  }

  return { ...state, createRoom, joinRoom, leaveRoom, endRoom };
}

function defaultConfirmReplace(): boolean {
  return window.confirm("현재 기기의 학생 추가 사건을 협업방 연표로 바꿀까요?");
}

function cloneEvents(events: UserTimelineEvent[]): UserTimelineEvent[] {
  return events.map(cloneEvent);
}

function cloneEvent(event: UserTimelineEvent): UserTimelineEvent {
  return { ...event };
}

function eventsMatch(left: UserTimelineEvent | undefined, right: UserTimelineEvent): boolean {
  if (!left) {
    return false;
  }

  return left.id === right.id &&
    left.year === right.year &&
    left.title === right.title &&
    left.description === right.description &&
    left.imageUrl === right.imageUrl &&
    left.groupName === right.groupName &&
    left.groupColor === right.groupColor &&
    left.category === right.category &&
    left.source === right.source;
}

function eventsMatchList(left: UserTimelineEvent[], right: UserTimelineEvent[]): boolean {
  return left.length === right.length && left.every((event, index) => eventsMatch(right[index], event));
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : "협업방을 연결하지 못했습니다.";
}
