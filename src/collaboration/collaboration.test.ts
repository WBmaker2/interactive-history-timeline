import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { createBroadcastTransport } from "./broadcastTransport";
import { createWebSocketTransport } from "./webSocketTransport";
import { useCollaboration } from "./useCollaboration";
import { CollaborationPanel } from "../components/CollaborationPanel";
import { isRoomCode, validateRoomEvents, type EventOperation, type RoomSession, type ServerMessage } from "./protocol";
import type { CollaborationTransport } from "./transport";
import type { UserTimelineEvent } from "../types";
import { defaultEvents } from "../data/defaultEvents";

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

async function flushBroadcast() {
  for (let index = 0; index < 6; index += 1) {
    await nextMicrotask();
  }
}

function createLimitEvents(count: number): UserTimelineEvent[] {
  return Array.from({ length: count }, (_, index) => ({
    ...firstEvent,
    id: `limit-${index}`,
    title: `사건 ${index}`
  }));
}

describe("collaboration policy", () => {
  it.each(defaultEvents.map((event) => [event.id]))("rejects reserved default event ID %s", (eventId) => {
    expect(validateRoomEvents([{ ...firstEvent, id: eventId }])).toBe(
      "기본 사건 ID는 협업 사건에 사용할 수 없습니다."
    );
  });

  it.each(["jpeg", "png", "webp"] as const)("accepts a valid %s raster data URL", (imageType) => {
    expect(
      validateRoomEvents([
        { ...firstEvent, id: `image-${imageType}`, imageUrl: `data:image/${imageType};base64,UklGRg==` }
      ])
    ).toBeNull();
  });

  it("accepts an exact 180KB raster payload and HTTP/HTTPS images", () => {
    expect(
      validateRoomEvents([
        { ...firstEvent, id: "exact-image", imageUrl: `data:image/png;base64,${"A".repeat(245_760)}` },
        { ...firstEvent, id: "http-image", imageUrl: "http://example.com/history.jpg" },
        { ...firstEvent, id: "https-image", imageUrl: "https://example.com/history.webp" }
      ])
    ).toBeNull();
  });

  it("accepts only six characters from the unambiguous room-code alphabet", () => {
    expect(isRoomCode("AB23CD")).toBe(true);
    expect(isRoomCode("AB10IO")).toBe(false);
    expect(isRoomCode("AB23C")).toBe(false);
    expect(isRoomCode("AB23C-")).toBe(false);
  });
});

describe("Broadcast collaboration transport", () => {
  afterEach(() => TestBroadcastChannel.reset());

  it("rejects reserved IDs in initial room events", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23RS"
    });

    await expect(teacher.createRoom([{ ...firstEvent, id: "joseon-founded" }])).rejects.toThrow(
      "기본 사건 ID는 협업 사건에 사용할 수 없습니다."
    );
    expect(TestBroadcastChannel.channels.size).toBe(0);
  });

  it("creates a six-character room, gives joiners a snapshot, sends presence, and cleans up", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "AB23CD"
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

    expect(isRoomCode(teacherSession.code)).toBe(true);
    expect(studentSession).toMatchObject({
      code: "AB23CD",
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

  it("keeps a room alive when a student leaves and ends it when the teacher leaves", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DM"
    });
    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    await student.joinRoom(teacherSession.code);

    student.leave();
    await flushBroadcast();

    const replacement = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "replacement-client",
      joinTimeoutMs: 100
    });
    const replacementMessages: ServerMessage[] = [];
    replacement.subscribe((message) => replacementMessages.push(message));
    await expect(replacement.joinRoom(teacherSession.code)).resolves.toMatchObject({ role: "student" });
    replacementMessages.length = 0;

    teacher.leave();
    await flushBroadcast();

    expect(replacementMessages).toContainEqual({ type: "room-ended" });
    expect(TestBroadcastChannel.channels.size).toBe(0);
  });

  it("strips unknown identity fields from created and joined snapshots", async () => {
    const unsafeEvent = { ...firstEvent, studentName: "저장하면 안 되는 이름" } as UserTimelineEvent;
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DE"
    });
    const teacherSession = await teacher.createRoom([unsafeEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentSession = await student.joinRoom(teacherSession.code);

    expect(teacherSession.events[0]).not.toHaveProperty("studentName");
    expect(studentSession.events[0]).not.toHaveProperty("studentName");
    student.leave();
    teacher.leave();
  });

  it("rejects an invalid incoming snapshot and restores the teacher snapshot", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DF"
    });
    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentMessages: ServerMessage[] = [];
    student.subscribe((message) => studentMessages.push(message));
    await student.joinRoom(teacherSession.code);
    studentMessages.length = 0;

    const rogue = new TestBroadcastChannel(`history-timeline-room:${teacherSession.code}`);
    rogue.postMessage({
      type: "snapshot",
      presence: 99,
      events: [{ ...firstEvent, title: "가".repeat(81) }]
    });
    await flushBroadcast();

    expect(studentMessages).toContainEqual(
      expect.objectContaining({ type: "error", message: expect.stringMatching(/스냅샷|최신 연표/) })
    );
    expect(studentMessages).toContainEqual({ type: "snapshot", presence: 2, events: [firstEvent] });
    rogue.close();
    student.leave();
    teacher.leave();
  });

  it("rejects an invalid local operation with an authoritative snapshot and Korean error", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DG"
    });
    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentMessages: ServerMessage[] = [];
    student.subscribe((message) => studentMessages.push(message));
    await student.joinRoom(teacherSession.code);
    studentMessages.length = 0;

    student.publish({
      type: "event-upsert",
      opId: "invalid-local",
      clientId: "student-client",
      updatedAt: 100,
      event: { ...firstEvent, id: "invalid", title: "가".repeat(81) }
    });

    expect(studentMessages[0]).toEqual({ type: "snapshot", presence: 2, events: [firstEvent] });
    expect(studentMessages[1]).toEqual(expect.objectContaining({
      type: "error",
      message: expect.stringMatching(/사건 이름.*올바르지.*최신 연표/)
    }));
    expect(studentMessages[1].type === "error" ? studentMessages[1].message : "").not.toMatch(/200개/);
    student.leave();
    teacher.leave();
  });

  it("reports duplicate and stale operations without blaming the event limit", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DN"
    });
    const teacherMessages: ServerMessage[] = [];
    teacher.subscribe((message) => teacherMessages.push(message));
    await teacher.createRoom([firstEvent]);

    const acceptedOperation: EventOperation = {
      type: "event-upsert",
      opId: "accepted-operation",
      clientId: "teacher-client",
      updatedAt: 100,
      event: { ...firstEvent, title: "최신 사건" }
    };
    teacher.publish(acceptedOperation);
    teacherMessages.length = 0;

    teacher.publish(acceptedOperation);
    expect(teacherMessages[1]).toEqual(expect.objectContaining({
      type: "error",
      message: expect.stringMatching(/이미 처리.*최신 연표/)
    }));
    expect(teacherMessages[1].type === "error" ? teacherMessages[1].message : "").not.toMatch(/200개/);
    teacherMessages.length = 0;

    teacher.publish({
      ...acceptedOperation,
      opId: "stale-operation",
      updatedAt: 99,
      event: { ...firstEvent, title: "오래된 사건" }
    });
    expect(teacherMessages[1]).toEqual(expect.objectContaining({
      type: "error",
      message: expect.stringMatching(/더 최신.*최신 연표/)
    }));
    expect(teacherMessages[1].type === "error" ? teacherMessages[1].message : "").not.toMatch(/200개/);
    teacher.leave();
  });

  it("rejects an invalid incoming operation and returns the teacher snapshot to its origin", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DK"
    });
    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentMessages: ServerMessage[] = [];
    student.subscribe((message) => studentMessages.push(message));
    await student.joinRoom(teacherSession.code);
    studentMessages.length = 0;

    const rogue = new TestBroadcastChannel(`history-timeline-room:${teacherSession.code}`);
    rogue.postMessage({
      type: "event-operation",
      senderId: "student-client",
      operation: {
        type: "event-upsert",
        opId: "invalid-incoming",
        clientId: "student-client",
        updatedAt: 100,
        event: { ...firstEvent, id: "invalid", title: "가".repeat(81) }
      }
    });
    await flushBroadcast();

    expect(studentMessages[0]).toEqual({ type: "snapshot", presence: 2, events: [firstEvent] });
    expect(studentMessages[1]).toEqual(
      expect.objectContaining({ type: "error", message: expect.stringMatching(/최신 연표/) })
    );
    rogue.close();
    student.leave();
    teacher.leave();
  });

  it("rejects a reserved-ID upsert and returns the authoritative snapshot to its origin", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23RK"
    });
    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentMessages: ServerMessage[] = [];
    student.subscribe((message) => studentMessages.push(message));
    await student.joinRoom(teacherSession.code);
    studentMessages.length = 0;

    const rogue = new TestBroadcastChannel(`history-timeline-room:${teacherSession.code}`);
    rogue.postMessage({
      type: "event-operation",
      senderId: "student-client",
      operation: {
        type: "event-upsert",
        opId: "reserved-incoming",
        clientId: "student-client",
        updatedAt: 100,
        event: { ...firstEvent, id: "joseon-founded", title: "충돌 사건" }
      }
    });
    await flushBroadcast();

    expect(studentMessages[0]).toEqual({ type: "snapshot", presence: 2, events: [firstEvent] });
    expect(studentMessages[1]).toEqual(
      expect.objectContaining({
        type: "error",
        message: expect.stringMatching(/기본 사건 ID.*최신 연표/)
      })
    );
    const snapshots = studentMessages.filter(
      (message): message is Extract<ServerMessage, { type: "snapshot" }> => message.type === "snapshot"
    );
    expect(snapshots.every((snapshot) => snapshot.events.every((event) => event.id !== "joseon-founded"))).toBe(true);
    rogue.close();
    student.leave();
    teacher.leave();
  });

  it("rejects the 201st active event and restores the origin to 200 events", async () => {
    const initialEvents = createLimitEvents(200);
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DH"
    });
    const teacherSession = await teacher.createRoom(initialEvents);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    const studentMessages: ServerMessage[] = [];
    student.subscribe((message) => studentMessages.push(message));
    await student.joinRoom(teacherSession.code);
    studentMessages.length = 0;

    const rogue = new TestBroadcastChannel(`history-timeline-room:${teacherSession.code}`);
    rogue.postMessage({
      type: "event-operation",
      senderId: "student-client",
      operation: {
        type: "event-upsert",
        opId: "event-201",
        clientId: "student-client",
        updatedAt: 100,
        event: { ...firstEvent, id: "limit-200", title: "201번째 사건" }
      }
    });
    await flushBroadcast();

    expect(studentMessages).toContainEqual(
      expect.objectContaining({ type: "snapshot", events: expect.arrayContaining(initialEvents) })
    );
    const authoritative = studentMessages.find((message) => message.type === "snapshot");
    expect(authoritative?.type === "snapshot" ? authoritative.events : []).toHaveLength(200);
    expect(studentMessages).toContainEqual(
      expect.objectContaining({ type: "error", message: expect.stringMatching(/200개|최신 연표/) })
    );
    rogue.close();
    student.leave();
    teacher.leave();
  });

  it("strips unknown fields from accepted Broadcast upserts", async () => {
    const teacher = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "teacher-client",
      codeGenerator: () => "BC23DJ"
    });
    const teacherMessages: ServerMessage[] = [];
    teacher.subscribe((message) => teacherMessages.push(message));
    const teacherSession = await teacher.createRoom([firstEvent]);
    const student = createBroadcastTransport({
      BroadcastChannel: TestBroadcastChannel,
      clientId: "student-client",
      joinTimeoutMs: 100
    });
    await student.joinRoom(teacherSession.code);

    student.publish({
      type: "event-upsert",
      opId: "safe-upsert",
      clientId: "student-client",
      updatedAt: 100,
      event: { ...firstEvent, id: "upserted", studentName: "방송 금지" } as UserTimelineEvent
    });
    await flushBroadcast();

    const snapshot = [...teacherMessages]
      .reverse()
      .find((message): message is Extract<ServerMessage, { type: "snapshot" }> => message.type === "snapshot");
    const upserted = snapshot?.type === "snapshot" ? snapshot.events.find((event) => event.id === "upserted") : undefined;
    expect(upserted).toBeDefined();
    expect(upserted).not.toHaveProperty("studentName");
    student.leave();
    teacher.leave();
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

  receive(message: unknown) {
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

  it("ends the room when teacher cleanup invokes leave", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.createRoom([firstEvent]);
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];

    expect(JSON.parse(socket.sent[0])).toEqual({ type: "create-room", initialEvents: [firstEvent] });
    socket.receive({
      type: "room-session",
      session: { code: "WS23AB", role: "teacher", presence: 1, events: [firstEvent], teacherToken: "private" }
    });
    await expect(roomPromise).resolves.toMatchObject({ code: "WS23AB", role: "teacher" });

    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));
    socket.receive({ type: "snapshot", presence: 2, events: [{ ...firstEvent, title: "서버 최신 사건" }] });
    expect(received).toContainEqual(expect.objectContaining({ type: "snapshot", presence: 2 }));

    transport.leave();
    expect(socket.sent.map((message) => JSON.parse(message).type)).toContain("end-room");
    expect(socket.sent.map((message) => JSON.parse(message).type)).not.toContain("leave-room");
    expect(received.some((message) => message.type === "connection-closed")).toBe(false);
    expect(socket.readyState).toBe(3);
  });

  it("leaves without ending the room when a student invokes leave", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.joinRoom("WS23AD");
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];
    socket.receive({
      type: "room-session",
      session: { code: "WS23AD", role: "student", presence: 2, events: [firstEvent] }
    });
    await roomPromise;
    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));

    transport.leave();

    expect(socket.sent.map((message) => JSON.parse(message).type)).toContain("leave-room");
    expect(socket.sent.map((message) => JSON.parse(message).type)).not.toContain("end-room");
    expect(received.some((message) => message.type === "connection-closed")).toBe(false);
    expect(socket.readyState).toBe(3);
  });

  it("emits a distinct reconnect message when a connected socket closes unexpectedly", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.joinRoom("WS23AE");
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];
    socket.receive({
      type: "room-session",
      session: { code: "WS23AE", role: "student", presence: 2, events: [firstEvent] }
    });
    await roomPromise;
    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));

    socket.close();

    expect(received).toContainEqual({
      type: "connection-closed",
      message: expect.stringMatching(/연결.*끊|다시 연결/)
    });
    expect(received.some((message) => message.type === "error")).toBe(false);
  });

  it("does not report an unexpected close after room-ended", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.joinRoom("WS23AF");
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];
    socket.receive({
      type: "room-session",
      session: { code: "WS23AF", role: "student", presence: 2, events: [firstEvent] }
    });
    await roomPromise;
    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));

    socket.receive({ type: "room-ended" });
    socket.close();

    expect(received).toEqual([{ type: "room-ended" }]);
  });

  it("rolls back an invalid local operation before sending it", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.createRoom([firstEvent]);
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];
    socket.receive({
      type: "room-session",
      session: { code: "WS23AC", role: "student", presence: 2, events: [firstEvent] }
    });
    await roomPromise;
    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));

    transport.publish({
      type: "event-upsert",
      opId: "invalid-websocket",
      clientId: "student-client",
      updatedAt: 100,
      event: { ...firstEvent, title: "가".repeat(81) }
    });

    expect(received[0]).toEqual({ type: "snapshot", presence: 2, events: [firstEvent] });
    expect(received[1]).toEqual(expect.objectContaining({
      type: "error",
      message: expect.stringMatching(/사건 이름.*올바르지.*최신 연표/)
    }));
    expect(socket.sent.map((message) => JSON.parse(message).type)).not.toContain("event-operation");
    transport.leave();
  });

  it("rejects and closes a pending connection after a malformed room session", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.joinRoom("WS23PG");
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];

    socket.receive({
      type: "room-session",
      session: { code: "bad", role: "owner", presence: 0, events: "not-an-event-list", teacherToken: 42 }
    });

    await expect(roomPromise).rejects.toThrow(/협업 서버 응답 형식/);
    expect(socket.readyState).toBe(3);
  });

  it("accepts sanitized valid server messages", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.joinRoom("WS23VL");
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];
    socket.receive({
      type: "room-session",
      session: { code: "WS23VL", role: "student", presence: 2, events: [{ ...firstEvent, studentName: "제거" }] }
    });
    const session = await roomPromise;
    expect(session.events[0]).not.toHaveProperty("studentName");

    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));
    socket.receive({
      type: "snapshot",
      presence: 3,
      events: [{ ...firstEvent, title: "검증된 서버 사건", studentName: "제거" }]
    });
    socket.receive({ type: "presence", presence: 4 });
    socket.receive({ type: "error", message: "서버 안내" });

    expect(received).toEqual([
      { type: "snapshot", presence: 3, events: [{ ...firstEvent, title: "검증된 서버 사건" }] },
      { type: "presence", presence: 4 },
      { type: "error", message: "서버 안내" }
    ]);
    transport.leave();
  });

  it("rejects malformed connected messages without replacing the last valid snapshot", async () => {
    const transport = createWebSocketTransport("ws://127.0.0.1:8787", { WebSocket: TestWebSocket });
    const roomPromise = transport.joinRoom("WS23KV");
    await nextMicrotask();
    const socket = TestWebSocket.instances[0];
    socket.receive({
      type: "room-session",
      session: { code: "WS23KV", role: "student", presence: 2, events: [firstEvent] }
    });
    await roomPromise;
    const received: ServerMessage[] = [];
    transport.subscribe((message) => received.push(message));

    socket.receive({
      type: "snapshot",
      presence: 3,
      events: [{ ...firstEvent, title: "마지막 정상 사건" }]
    });
    socket.receive({
      type: "snapshot",
      presence: 99,
      events: [{ ...firstEvent, title: "가".repeat(81) }]
    });
    socket.receive({
      type: "snapshot",
      presence: 99,
      events: [{ ...firstEvent, id: "joseon-founded", title: "예약 ID 사건" }]
    });
    socket.receive({ type: "presence", presence: 0 });
    socket.receive({ type: "unknown-server-message", value: true });

    expect(received.filter((message) => message.type === "error")).toHaveLength(4);
    expect(received.filter((message) => message.type === "error")).toEqual(
      Array.from({ length: 4 }, () => ({
        type: "error",
        message: expect.stringMatching(/협업 서버 응답 형식/)
      }))
    );
    expect(received.some((message) => message.type === "presence" && message.presence === 0)).toBe(false);

    transport.publish({
      type: "event-upsert",
      opId: "invalid-after-server-message",
      clientId: "student-client",
      updatedAt: 100,
      event: { ...firstEvent, title: "가".repeat(81) }
    });
    const latestSnapshot = [...received]
      .reverse()
      .find((message): message is Extract<ServerMessage, { type: "snapshot" }> => message.type === "snapshot");
    expect(latestSnapshot).toEqual({
      type: "snapshot",
      presence: 3,
      events: [{ ...firstEvent, title: "마지막 정상 사건" }]
    });
    expect(socket.readyState).toBe(1);
    transport.leave();
  });
});

class TestTransport implements CollaborationTransport {
  readonly published: EventOperation[] = [];
  joinCalls = 0;
  emitSessionDuringJoin = false;
  private listener: ((message: ServerMessage) => void) | null = null;
  private readonly session: RoomSession = {
    code: "HK23AB",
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
    if (this.emitSessionDuringJoin) {
      this.emit({ type: "room-session", session: this.session });
    }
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
  transportFactory,
  onInitialRoomReplace
}: {
  transport: TestTransport;
  confirmReplace?: () => boolean;
  transportFactory?: () => CollaborationTransport;
  onInitialRoomReplace?: (events: UserTimelineEvent[]) => void;
}) {
  const [events, setEvents] = useState<UserTimelineEvent[]>([firstEvent]);
  const collaboration = useCollaboration({
    userEvents: events,
    setUserEvents: setEvents,
    transportFactory: transportFactory ?? (() => transport),
    confirmReplace,
    onInitialRoomReplace
  } as Parameters<typeof useCollaboration>[0]);

  return createElement(
    "div",
    null,
    createElement("button", { type: "button", onClick: () => void collaboration.createRoom() }, "create room"),
    createElement(
      "button",
      { type: "button", onClick: () => setEvents((current) => [...current, { ...firstEvent, id: "local", title: "로컬 수정" }]) },
      "add local event"
    ),
    createElement("button", { type: "button", onClick: () => void collaboration.joinRoom("JN23AB") }, "join room"),
    createElement("output", null, events.map((event) => event.title).join(",")),
    createElement("output", null, collaboration.status),
    createElement("output", null, collaboration.error ?? "")
  );
}

function CollaborationPanelHarness({ transport }: { transport: TestTransport }) {
  const [events, setEvents] = useState<UserTimelineEvent[]>([firstEvent]);
  const collaboration = useCollaboration({
    userEvents: events,
    setUserEvents: setEvents,
    transportFactory: () => transport
  });

  return createElement(
    "div",
    null,
    createElement(CollaborationPanel, collaboration),
    createElement("output", { "aria-label": "협업 상태" }, collaboration.status),
    createElement("output", { "aria-label": "협업 방 코드" }, collaboration.roomCode ?? "없음"),
    createElement("output", { "aria-label": "협업 역할" }, collaboration.role ?? "없음"),
    createElement("output", { "aria-label": "협업 인원" }, String(collaboration.presence))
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

  it("notifies exactly once when an initial join replaces local events", async () => {
    const user = userEvent.setup();
    const transport = new TestTransport();
    transport.emitSessionDuringJoin = true;
    const onInitialRoomReplace = vi.fn();
    render(createElement(CollaborationHarness, { transport, onInitialRoomReplace }));

    await user.click(screen.getByRole("button", { name: "join room" }));

    await waitFor(() => expect(onInitialRoomReplace).toHaveBeenCalledOnce());
    expect(onInitialRoomReplace).toHaveBeenCalledWith([firstEvent]);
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

  it("rolls the origin back to a server snapshot and keeps the Korean rejection visible", async () => {
    const user = userEvent.setup();
    const transport = new TestTransport();
    render(createElement(CollaborationHarness, { transport }));

    await user.click(screen.getByRole("button", { name: "create room" }));
    await user.click(screen.getByRole("button", { name: "add local event" }));
    await waitFor(() => expect(transport.published).toHaveLength(1));

    await act(async () => {
      transport.emit({ type: "snapshot", presence: 1, events: [firstEvent] });
      transport.emit({ type: "error", message: "변경을 적용하지 못해 최신 연표로 되돌렸습니다." });
    });

    expect(screen.getByText("첫 사건")).toBeInTheDocument();
    expect(screen.queryByText(/로컬 수정/)).not.toBeInTheDocument();
    expect(screen.getByText("변경을 적용하지 못해 최신 연표로 되돌렸습니다.")).toBeInTheDocument();
  });

  it("leaves connected state when the room is ended or expires", async () => {
    const user = userEvent.setup();
    const transport = new TestTransport();
    render(createElement(CollaborationHarness, { transport }));

    await user.click(screen.getByRole("button", { name: "create room" }));
    expect(screen.getByText("connected")).toBeInTheDocument();

    await act(async () => {
      transport.emit({ type: "room-ended" });
    });

    expect(screen.getByText("idle")).toBeInTheDocument();
  });

  it("clears room ownership and teacher controls after an unexpected connection close", async () => {
    const user = userEvent.setup();
    const transport = new TestTransport();
    render(createElement(CollaborationPanelHarness, { transport }));

    await user.click(screen.getByRole("button", { name: "방 만들기" }));
    expect(screen.getByRole("button", { name: "방 종료" })).toBeInTheDocument();
    expect(screen.getByLabelText("협업 방 코드")).toHaveTextContent("HK23AB");
    expect(screen.getByLabelText("협업 역할")).toHaveTextContent("teacher");
    expect(screen.getByLabelText("협업 인원")).toHaveTextContent("1");

    await act(async () => {
      transport.emit({
        type: "connection-closed",
        message: "협업 서버 연결이 끊어졌습니다. 다시 연결해 주세요."
      });
    });

    expect(screen.getByLabelText("협업 상태")).toHaveTextContent("error");
    expect(screen.getByLabelText("협업 방 코드")).toHaveTextContent("없음");
    expect(screen.getByLabelText("협업 역할")).toHaveTextContent("없음");
    expect(screen.getByLabelText("협업 인원")).toHaveTextContent("0");
    expect(screen.queryByRole("button", { name: "방 종료" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "코드 복사" })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("협업 서버 연결이 끊어졌습니다. 다시 연결해 주세요.");
  });
});

describe("CollaborationPanel clipboard feedback", () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

  afterEach(() => {
    if (originalClipboard) {
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("shows failure when the Clipboard API is missing", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(createElement(CollaborationPanel, connectedPanelProps()));

    await user.click(screen.getByRole("button", { name: "코드 복사" }));

    expect(await screen.findByRole("status")).toHaveTextContent("방 코드를 복사하지 못했습니다.");
    expect(screen.queryByText("방 코드를 복사했습니다.")).not.toBeInTheDocument();
  });

  it("shows failure when Clipboard.writeText rejects", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true
    });
    render(createElement(CollaborationPanel, connectedPanelProps()));

    await user.click(screen.getByRole("button", { name: "코드 복사" }));

    expect(await screen.findByRole("status")).toHaveTextContent("방 코드를 복사하지 못했습니다.");
    expect(screen.queryByText("방 코드를 복사했습니다.")).not.toBeInTheDocument();
  });
});

it("uses natural Korean wording for a connected student", () => {
  render(createElement(CollaborationPanel, { ...connectedPanelProps(), role: "student", presence: 2 }));

  expect(screen.getByText("학생으로 연결됨 · 2명 참여")).toBeInTheDocument();
});

describe("CollaborationPanel role actions", () => {
  it("shows only room end to a teacher", () => {
    render(createElement(CollaborationPanel, connectedPanelProps()));

    expect(screen.getByRole("button", { name: "방 종료" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "방 나가기" })).not.toBeInTheDocument();
  });

  it("shows only room leave to a student", () => {
    render(createElement(CollaborationPanel, { ...connectedPanelProps(), role: "student" }));

    expect(screen.getByRole("button", { name: "방 나가기" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "방 종료" })).not.toBeInTheDocument();
  });
});

function connectedPanelProps() {
  return {
    roomCode: "AB23CD",
    role: "teacher" as const,
    presence: 1,
    status: "connected" as const,
    error: null,
    createRoom: vi.fn(async () => true),
    joinRoom: vi.fn(async () => true),
    leaveRoom: vi.fn(),
    endRoom: vi.fn()
  };
}
