import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { createBroadcastTransport } from "./broadcastTransport";
import { createWebSocketTransport } from "./webSocketTransport";
import { useCollaboration } from "./useCollaboration";
import type { EventOperation, RoomSession, ServerMessage } from "./protocol";
import type { CollaborationTransport } from "./transport";
import type { UserTimelineEvent } from "../types";

class TestBroadcastChannel {
  static channels = new Map<string, Set<TestBroadcastChannel>>();
  private readonly listeners = new Set<(event: MessageEvent) => void>();
  private closed = false;

  constructor(readonly name: string) {
    const peers = TestBroadcastChannel.channels.get(name) ?? new Set<TestBroadcastChannel>();
    peers.add(this);
    TestBroadcastChannel.channels.set(name, peers);
  }

  addEventListener(type: "message", listener: (event: MessageEvent) => void) {
    if (type === "message") {
      this.listeners.add(listener);
    }
  }

  removeEventListener(type: "message", listener: (event: MessageEvent) => void) {
    if (type === "message") {
      this.listeners.delete(listener);
    }
  }

  postMessage(data: unknown) {
    for (const peer of TestBroadcastChannel.channels.get(this.name) ?? []) {
      if (peer !== this && !peer.closed) {
        queueMicrotask(() => peer.listeners.forEach((listener) => listener({ data } as MessageEvent)));
      }
    }
  }

  close() {
    this.closed = true;
    const peers = TestBroadcastChannel.channels.get(this.name);
    peers?.delete(this);
    if (peers?.size === 0) {
      TestBroadcastChannel.channels.delete(this.name);
    }
  }

  static reset() {
    TestBroadcastChannel.channels.clear();
  }
}

const firstEvent: UserTimelineEvent = {
  id: "first",
  year: 1450,
  title: "첫 사건",
  description: "방을 만들 때 있던 사건입니다.",
  source: "user"
};

function nextMicrotask() {
  return new Promise<void>((resolve) => queueMicrotask(() => resolve()));
}

describe("Broadcast collaboration transport", () => {
  afterEach(() => TestBroadcastChannel.reset());

  it("creates a six-character room, gives joiners a snapshot, sends presence, and cleans up", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "AB12CD"
    });
    const teacherMessages: ServerMessage[] = [];
    teacher.subscribe((message) => teacherMessages.push(message));

    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentMessages: ServerMessage[] = [];
    student.subscribe((message) => studentMessages.push(message));
    const studentSession = await student.joinRoom(teacherSession.code);

    expect(teacherSession.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(studentSession).toMatchObject({
      code: "AB12CD",
      role: "student",
      presence: 2,
      events: [firstEvent]
    });
    expect(teacherMessages).toContainEqual({ type: "presence", presence: 2 });

    student.publish({
      type: "event-upsert",
      opId: "student-add",
      clientId: "student-client",
      updatedAt: 100,
      event: { ...firstEvent, id: "second", title: "둘째 사건" }
    });
    await nextMicrotask();
    await nextMicrotask();

    expect(teacherMessages).toContainEqual(
      expect.objectContaining({
        type: "snapshot",
        events: expect.arrayContaining([expect.objectContaining({ id: "second" })])
      })
    );

    student.leave();
    await nextMicrotask();
    expect(teacherMessages).toContainEqual({ type: "presence", presence: 1 });
    teacher.leave();
    expect(TestBroadcastChannel.channels.size).toBe(0);
  });
});

class TestWebSocket {
  static instances: TestWebSocket[] = [];
  readonly sent: string[] = [];
  private readonly listeners = new Map<string, Set<(event: Event) => void>>();
  readyState = 0;

  constructor(readonly url: string) {
    TestWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.emit("open");
    });
  }

  addEventListener(type: string, listener: (event: Event) => void) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
    this.emit("close");
  }

  receive(message: ServerMessage) {
    this.emit("message", { data: JSON.stringify(message) } as MessageEvent);
  }

  private emit(type: string, event = new Event(type)) {
    this.listeners.get(type)?.forEach((listener) => listener(event));
  }
}

describe("WebSocket collaboration transport", () => {
  afterEach(() => {
    TestWebSocket.instances = [];
  });

  it("sends room requests after connecting, accepts server snapshots, and closes on leave", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.createRoom([firstEvent]);
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];

    expect(JSON.parse(socket.sent[0])).toEqual({ type: "create-room", initialEvents: [firstEvent] });
    socket.receive({
      type: "room-session",
      session: { code: "WS12AB", role: "teacher", presence: 1, events: [firstEvent], teacherToken: "private" }
    });
    await expect(roomPromise).resolves.toMatchObject({ code: "WS12AB", role: "teacher" });

    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));
    socket.receive({ type: "snapshot", presence: 2, events: [{ ...firstEvent, title: "서버 최신 사건" }] });
    expect(received).toContainEqual(expect.objectContaining({ type: "snapshot", presence: 2 }));

    transport.leave();
    expect(socket.readyState).toBe(3);
  });
});

class TestTransport implements CollaborationTransport {
  readonly published: EventOperation[] = [];
  joinCalls = 0;
  private listener: ((message: ServerMessage) => void) | null = null;
  private readonly session: RoomSession = {
    code: "HOOK12",
    role: "teacher",
    presence: 1,
    events: [firstEvent],
    teacherToken: "teacher-secret"
  };

  async createRoom(): Promise<RoomSession> {
    return this.session;
  }

  async joinRoom(): Promise<RoomSession> {
    this.joinCalls += 1;
    return this.session;
  }

  publish(operation: EventOperation) {
    this.published.push(operation);
  }

  subscribe(listener: (message: ServerMessage) => void) {
    this.listener = listener;
    return () => {
      this.listener = null;
    };
  }

  endRoom() {}

  leave() {}

  emit(message: ServerMessage) {
    this.listener?.(message);
  }
}

function CollaborationHarness({
  transport,
  confirmReplace = () => true,
  transportFactory
}: {
  transport: TestTransport;
  confirmReplace?: () => boolean;
  transportFactory?: () => CollaborationTransport;
}) {
  const [events, setEvents] = useState<UserTimelineEvent[]>([firstEvent]);
  const collaboration = useCollaboration({
    userEvents: events,
    setUserEvents: setEvents,
    transportFactory: transportFactory ?? (() => transport),
    confirmReplace
  });

  return createElement(
    "div",
    null,
    createElement("button", { type: "button", onClick: () => void collaboration.createRoom() }, "create room"),
    createElement(
      "button",
      { type: "button", onClick: () => setEvents((current) => [...current, { ...firstEvent, id: "local", title: "로컬 수정" }]) },
      "add local event"
    ),
    createElement("button", { type: "button", onClick: () => void collaboration.joinRoom("JOIN12") }, "join room"),
    createElement("output", null, events.map((event) => event.title).join(",")),
    createElement("output", null, collaboration.status)
  );
}

describe("useCollaboration", () => {
  it("publishes local diffs but suppresses the feedback loop while applying a remote snapshot", async () => {
    const user = userEvent.setup();
    const transport = new TestTransport();
    vi.spyOn(Date, "now").mockReturnValue(100);
    render(createElement(CollaborationHarness, { transport }));

    await user.click(screen.getByRole("button", { name: "create room" }));
    await user.click(screen.getByRole("button", { name: "add local event" }));
    await waitFor(() => expect(transport.published).toHaveLength(1));
    expect(transport.published[0]).toMatchObject({ type: "event-upsert", event: { id: "local" } });

    await act(async () => {
      transport.emit({ type: "snapshot", presence: 2, events: [{ ...firstEvent, title: "원격 최신 사건" }] });
    });
    await waitFor(() => expect(screen.getByText("원격 최신 사건")).toBeInTheDocument());
    expect(transport.published).toHaveLength(1);
  });

  it("asks before replacing existing local events when joining a room", async () => {
    const user = userEvent.setup();
    const transport = new TestTransport();
    const confirmReplace = vi.fn(() => false);
    render(createElement(CollaborationHarness, { transport, confirmReplace }));

    await user.click(screen.getByRole("button", { name: "join room" }));

    expect(confirmReplace).toHaveBeenCalledOnce();
    expect(transport.joinCalls).toBe(0);
  });

  it("reports a transport setup failure instead of leaving the room connection pending", async () => {
    const user = userEvent.setup();
    const transportFactory = vi.fn(() => {
      throw new Error("협업 기능을 사용할 수 없습니다.");
    });
    render(createElement(CollaborationHarness, { transport: new TestTransport(), transportFactory }));

    await user.click(screen.getByRole("button", { name: "create room" }));

    await waitFor(() => expect(screen.getByText("error")).toBeInTheDocument());
    expect(transportFactory).toHaveBeenCalledOnce();
  });
});
