import assert from "node:assert/strict";
import test from "node:test";
import { WebSocket } from "ws";
import { isRoomCode } from "../shared/roomCode.mjs";
import { createCollaborationServer } from "./collaboration-server.mjs";
import { RoomStore } from "./roomStore.mjs";

const HOUR = 60 * 60 * 1000;

function event(id, overrides = {}) {
  return {
    id,
    year: 1450,
    title: `사건 ${id}`,
    description: "공동 연표의 사건입니다.",
    source: "user",
    ...overrides
  };
}

function operation(eventId, updatedAt, clientId, overrides = {}) {
  return {
    type: "event-upsert",
    opId: `op-${eventId}-${updatedAt}-${clientId}`,
    clientId,
    updatedAt,
    event: event(eventId, overrides)
  };
}

class CapturingRoomStore extends RoomStore {
  joinedSession = null;

  joinRoom(...args) {
    this.joinedSession = super.joinRoom(...args);
    return this.joinedSession;
  }
}

test("creates six-character rooms and gives joined students the current snapshot and presence", () => {
  const store = new RoomStore({ codeGenerator: () => "AB23CD", tokenGenerator: () => "teacher-secret" });
  const teacher = store.createRoom([event("first")]);

  assert.equal(isRoomCode(teacher.code), true);
  assert.equal(teacher.role, "teacher");
  assert.equal(teacher.teacherToken, "teacher-secret");
  assert.equal(teacher.presence, 1);

  const student = store.joinRoom(teacher.code);

  assert.equal(student.role, "student");
  assert.equal(student.teacherToken, undefined);
  assert.deepEqual(student.events.map((candidate) => candidate.id), ["first"]);
  assert.equal(student.presence, 2);
  assert.equal(store.getSnapshot(teacher.code).presence, 2);
});

test("deduplicates operations and resolves conflicting upserts by updatedAt then clientId", () => {
  const store = new RoomStore({ codeGenerator: () => "LWW234" });
  const teacher = store.createRoom([event("shared")]);
  const student = store.joinRoom(teacher.code);

  const first = operation("shared", 100, "client-a", { title: "첫 수정" });
  assert.equal(store.applyOperation(teacher.code, student, first).accepted, true);
  assert.deepEqual(store.applyOperation(teacher.code, student, first), {
    accepted: false,
    reason: "duplicate-operation"
  });

  assert.equal(
    store.applyOperation(teacher.code, student, operation("shared", 100, "client-z", { title: "동시 최신 수정" }))
      .accepted,
    true
  );
  assert.deepEqual(
    store.applyOperation(teacher.code, student, operation("shared", 99, "client-z", { title: "오래된 수정" })),
    { accepted: false, reason: "stale-operation" }
  );
  assert.equal(store.getSnapshot(teacher.code).events[0].title, "동시 최신 수정");
});

test("keeps delete tombstones so stale upserts cannot restore a deleted event", () => {
  const store = new RoomStore({ codeGenerator: () => "DEL234" });
  const teacher = store.createRoom([event("deleted")]);
  const student = store.joinRoom(teacher.code);

  assert.equal(
    store.applyOperation(teacher.code, student, {
      type: "event-delete",
      opId: "delete-1",
      clientId: "student-a",
      updatedAt: 300,
      eventId: "deleted"
    }).accepted,
    true
  );
  assert.deepEqual(store.getSnapshot(teacher.code).events, []);

  assert.deepEqual(
    store.applyOperation(teacher.code, student, operation("deleted", 300, "student-a", { title: "되살리기" })),
    { accepted: false, reason: "stale-operation" }
  );
  assert.deepEqual(store.getSnapshot(teacher.code).events, []);
});

test("allows only the teacher to end a room and expires idle rooms after six hours", () => {
  let now = 10 * HOUR;
  const store = new RoomStore({ codeGenerator: () => "END234", now: () => now });
  const teacher = store.createRoom([]);
  const student = store.joinRoom(teacher.code);

  assert.deepEqual(store.endRoom(teacher.code, student), { ended: false, reason: "teacher-only" });
  assert.deepEqual(store.endRoom(teacher.code, teacher), { ended: true });
  assert.throws(() => store.joinRoom(teacher.code), /찾을 수 없거나 만료된 방/);

  const expiringTeacher = store.createRoom([]);
  now += 6 * HOUR;
  assert.throws(() => store.joinRoom(expiringTeacher.code), /찾을 수 없거나 만료된 방/);
});

test("direct room creation reports expiry and reuses a fixed expired code", () => {
  let now = 12 * HOUR;
  let tokenIndex = 0;
  const store = new RoomStore({
    now: () => now,
    codeGenerator: () => "RE23US",
    tokenGenerator: () => `teacher-${++tokenIndex}`
  });
  const first = store.createRoom([event("first-generation")]);

  now += 6 * HOUR;
  assert.throws(() => store.getSnapshot(first.code), /찾을 수 없거나 만료된 방/);
  const replacement = store.createRoomWithExpiry([event("second-generation")]);

  assert.deepEqual(replacement.expiredCodes, [first.code]);
  assert.equal(replacement.session.code, first.code);
  assert.deepEqual(replacement.session.events.map((candidate) => candidate.id), ["second-generation"]);

  now += 6 * HOUR;
  assert.throws(() => store.getSnapshot(first.code), /찾을 수 없거나 만료된 방/);
  const directReplacement = store.createRoom([event("third-generation")]);
  assert.equal(directReplacement.code, first.code);
  assert.deepEqual(directReplacement.events.map((candidate) => candidate.id), ["third-generation"]);
});

test("rejects malformed, duplicate-ID, and oversized event data without changing the room", () => {
  const store = new RoomStore({ codeGenerator: () => "SAFE23" });
  assert.throws(
    () => store.createRoom([event("joseon-founded")]),
    /기본 사건 ID는 협업 사건에 사용할 수 없습니다/
  );
  assert.throws(() => store.createRoom([event("duplicate"), event("duplicate")]), /중복된 사건 ID/);
  assert.throws(
    () => store.createRoom(Array.from({ length: 201 }, (_, index) => event(`event-${index}`))),
    /200개 이하/
  );

  const teacher = store.createRoom([event("kept")]);
  const student = store.joinRoom(teacher.code);
  const rejected = store.applyOperation(
    teacher.code,
    student,
    operation("oversized", 1, "student-a", { title: "가".repeat(81) })
  );

  assert.deepEqual(rejected, { accepted: false, reason: "malformed-event" });
  const reserved = store.applyOperation(
    teacher.code,
    student,
    operation("joseon-founded", 2, "student-a", { title: "기본 ID 충돌 사건" })
  );
  assert.deepEqual(reserved, { accepted: false, reason: "reserved-event-id" });
  assert.deepEqual(store.getSnapshot(teacher.code).events.map((candidate) => candidate.id), ["kept"]);
});

test("distinguishes malformed operations, event limits, and unauthorized members", () => {
  const store = new RoomStore();
  const teacher = store.createRoom([event("kept")]);
  const student = store.joinRoom(teacher.code);

  assert.deepEqual(
    store.applyOperation(teacher.code, student, {
      type: "event-delete",
      opId: "bad-delete",
      clientId: "student-a",
      updatedAt: 1,
      eventId: ""
    }),
    { accepted: false, reason: "malformed-operation" }
  );
  assert.deepEqual(
    store.applyOperation(teacher.code, { ...student, memberId: "not-a-member" }, operation("blocked", 2, "outsider")),
    { accepted: false, reason: "unauthorized" }
  );

  const fullTeacher = store.createRoom(Array.from({ length: 200 }, (_, index) => event(`full-${index}`)));
  const fullStudent = store.joinRoom(fullTeacher.code);
  assert.deepEqual(
    store.applyOperation(fullTeacher.code, fullStudent, operation("full-200", 3, "student-b")),
    { accepted: false, reason: "event-limit" }
  );
});

test("strips unknown identity fields before storing initial events and upserts", () => {
  const store = new RoomStore({ codeGenerator: () => "SAFE24" });
  const teacher = store.createRoom([event("initial", { studentName: "저장 금지" })]);
  const student = store.joinRoom(teacher.code);

  assert.equal("studentName" in store.getSnapshot(teacher.code).events[0], false);

  const result = store.applyOperation(
    teacher.code,
    student,
    operation("upserted", 10, "student-a", { studentName: "방송 금지" })
  );
  assert.equal(result.accepted, true);
  assert.equal("studentName" in store.getSnapshot(teacher.code).events.find((candidate) => candidate.id === "upserted"), false);
});

test("WebSocket server rejects reserved IDs in initial room events", async (t) => {
  const server = createCollaborationServer({ port: 0 });
  await server.start();
  t.after(async () => server.stop());

  const socket = await connect(`ws://127.0.0.1:${server.port}`);
  const messages = createMessageQueue(socket);
  t.after(() => socket.close());
  socket.send(JSON.stringify({ type: "create-room", initialEvents: [event("joseon-founded")] }));

  const response = await messages.take(() => true);
  assert.equal(response.type, "error");
  assert.match(response.message, /기본 사건 ID/);
});

test("WebSocket server gives multiple clients snapshots, keeps teacher authority private, and closes a room", async (t) => {
  const server = createCollaborationServer({ port: 0 });
  await server.start();
  t.after(async () => server.stop());

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  const teacherMessages = createMessageQueue(teacher);
  t.after(() => teacher.close());

  teacher.send(
    JSON.stringify({ type: "create-room", initialEvents: [event("server-first", { studentName: "응답 금지" })] })
  );
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");
  assert.equal(isRoomCode(teacherSession.session.code), true);
  assert.equal(teacherSession.session.role, "teacher");
  assert.equal(typeof teacherSession.session.teacherToken, "string");
  assert.equal("studentName" in teacherSession.session.events[0], false);

  const student = await connect(endpoint);
  const studentMessages = createMessageQueue(student);
  t.after(() => student.close());
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));

  const studentSession = await studentMessages.take((message) => message.type === "room-session");
  assert.equal(studentSession.session.role, "student");
  assert.equal(studentSession.session.teacherToken, undefined);
  assert.equal(studentSession.session.presence, 2);
  assert.equal((await teacherMessages.take((message) => message.type === "presence")).presence, 2);

  student.send(
    JSON.stringify({
      type: "event-operation",
      operation: operation("server-second", 10, "student-client", {
        title: "서버 동기화 사건",
        studentName: "브로드캐스트 금지"
      })
    })
  );
  const teacherSnapshot = await teacherMessages.take(
    (message) => message.type === "snapshot" && message.events.some((candidate) => candidate.id === "server-second")
  );
  assert.equal(teacherSnapshot.events.length, 2);
  assert.equal(
    "studentName" in teacherSnapshot.events.find((candidate) => candidate.id === "server-second"),
    false
  );

  student.send(JSON.stringify({ type: "end-room" }));
  assert.match((await studentMessages.take((message) => message.type === "error")).message, /교사/);

  const teacherClosed = waitForClose(teacher);
  const studentClosed = waitForClose(student);
  teacher.send(JSON.stringify({ type: "end-room" }));
  assert.equal((await teacherMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  assert.equal((await studentMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  await Promise.all([teacherClosed, studentClosed]);
  assert.equal(server.connectionCount, 0);
});

test("WebSocket server rejects the 201st event with an authoritative snapshot and Korean error", async (t) => {
  const server = createCollaborationServer({ port: 0 });
  await server.start();
  t.after(async () => server.stop());

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  const teacherMessages = createMessageQueue(teacher);
  t.after(() => teacher.close());
  const initialEvents = Array.from({ length: 200 }, (_, index) => event(`limit-${index}`));
  teacher.send(JSON.stringify({ type: "create-room", initialEvents }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  const studentMessages = createMessageQueue(student);
  t.after(() => student.close());
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");

  student.send(
    JSON.stringify({
      type: "event-operation",
      operation: operation("limit-200", 100, "student-client", { title: "201번째 사건" })
    })
  );

  const snapshot = await studentMessages.take((message) => message.type === "snapshot");
  const error = await studentMessages.take((message) => message.type === "error");
  assert.equal(snapshot.events.length, 200);
  assert.match(error.message, /200개/);
  assert.match(error.message, /최신 연표/);
});

test("WebSocket server maps malformed, duplicate, stale, and unauthorized rejections accurately", async (t) => {
  const roomStore = new CapturingRoomStore();
  const server = createCollaborationServer({ port: 0, roomStore });
  await server.start();
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) {
      socket.terminate();
    }
    await server.stop();
  });

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  sockets.push(teacher);
  const teacherMessages = createMessageQueue(teacher);
  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("mapped")] }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  sockets.push(student);
  const studentMessages = createMessageQueue(student);
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 2);

  const takeRejection = async () => {
    await studentMessages.take((message) => message.type === "snapshot");
    return (await studentMessages.take((message) => message.type === "error")).message;
  };

  student.send(
    JSON.stringify({
      type: "event-operation",
      operation: { type: "event-delete", opId: "bad-delete", clientId: "student-a", updatedAt: 5, eventId: "" }
    })
  );
  const malformedOperationMessage = await takeRejection();
  assert.match(malformedOperationMessage, /협업 작업.*올바르지/);
  assert.doesNotMatch(malformedOperationMessage, /200개/);

  student.send(
    JSON.stringify({
      type: "event-operation",
      operation: operation("malformed", 10, "student-a", { title: "가".repeat(81) })
    })
  );
  const malformedMessage = await takeRejection();
  assert.match(malformedMessage, /사건 데이터.*올바르지/);
  assert.doesNotMatch(malformedMessage, /200개/);

  student.send(
    JSON.stringify({
      type: "event-operation",
      operation: operation("joseon-founded", 15, "student-a", { title: "기본 ID 충돌 사건" })
    })
  );
  const reservedMessage = await takeRejection();
  assert.match(reservedMessage, /기본 사건 ID/);
  assert.match(reservedMessage, /최신 연표/);

  const duplicateOperation = operation("mapped", 20, "student-a", { title: "적용된 변경" });
  student.send(JSON.stringify({ type: "event-operation", operation: duplicateOperation }));
  await studentMessages.take(
    (message) => message.type === "snapshot" && message.events.some((candidate) => candidate.title === "적용된 변경")
  );
  student.send(JSON.stringify({ type: "event-operation", operation: duplicateOperation }));
  const duplicateMessage = await takeRejection();
  assert.match(duplicateMessage, /이미 처리/);
  assert.doesNotMatch(duplicateMessage, /200개/);

  student.send(
    JSON.stringify({ type: "event-operation", operation: operation("mapped", 30, "student-z", { title: "최신 변경" }) })
  );
  await studentMessages.take(
    (message) => message.type === "snapshot" && message.events.some((candidate) => candidate.title === "최신 변경")
  );
  student.send(
    JSON.stringify({ type: "event-operation", operation: operation("mapped", 29, "student-z", { title: "오래된 변경" }) })
  );
  const staleMessage = await takeRejection();
  assert.match(staleMessage, /더 최신/);
  assert.doesNotMatch(staleMessage, /200개/);

  roomStore.leaveRoom(teacherSession.session.code, roomStore.joinedSession);
  student.send(JSON.stringify({ type: "event-operation", operation: operation("blocked", 40, "student-a") }));
  const unauthorizedMessage = await takeRejection();
  assert.match(unauthorizedMessage, /권한/);
  assert.doesNotMatch(unauthorizedMessage, /200개/);

  const teacherClosed = waitForClose(teacher);
  const studentClosed = waitForClose(student);
  teacher.send(JSON.stringify({ type: "end-room" }));
  await Promise.all([teacherClosed, studentClosed]);
});

test("WebSocket server broadcasts room-ended and closes all room connections at the exact six-hour boundary", async (t) => {
  let now = 20 * HOUR;
  const roomStore = new RoomStore({ now: () => now });
  const server = createCollaborationServer({ port: 0, roomStore, expiryCheckIntervalMs: 5 });
  await server.start();
  t.after(async () => server.stop());

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  const teacherMessages = createMessageQueue(teacher);
  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("expiry")] }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  const studentMessages = createMessageQueue(student);
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");
  const teacherClosed = waitForClose(teacher);
  const studentClosed = waitForClose(student);

  now += 6 * HOUR;

  const [teacherEnded, studentEnded] = await Promise.all([
    teacherMessages.take((message) => message.type === "room-ended"),
    studentMessages.take((message) => message.type === "room-ended"),
    teacherClosed,
    studentClosed
  ]);
  assert.equal(teacherEnded.type, "room-ended");
  assert.equal(studentEnded.type, "room-ended");
  assert.equal(server.connectionCount, 0);
  assert.throws(() => roomStore.getSnapshot(teacherSession.session.code), /찾을 수 없거나 만료된 방/);
});

test("teacher socket close at the exact expiry boundary closes every room connection", async (t) => {
  let now = 30 * HOUR;
  const roomStore = new RoomStore({ now: () => now });
  const server = createCollaborationServer({ port: 0, roomStore, expiryCheckIntervalMs: 60_000 });
  await server.start();
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) {
      socket.terminate();
    }
    await server.stop();
  });

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  sockets.push(teacher);
  const teacherMessages = createMessageQueue(teacher);
  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("expiry-close-race")] }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  sockets.push(student);
  const studentMessages = createMessageQueue(student);
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 2);
  const teacherClosed = waitForClose(teacher);
  const studentClosed = waitForClose(student);

  now += 6 * HOUR;
  teacher.close();

  await teacherClosed;
  assert.equal((await studentMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  await studentClosed;
  assert.equal(server.connectionCount, 0);
  assert.throws(() => roomStore.getSnapshot(teacherSession.session.code), /찾을 수 없거나 만료된 방/);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() to finish after expiry cleanup.");
});

test("pre-join leave-room is closed normally by the server", async (t) => {
  const server = createCollaborationServer({ port: 0 });
  await server.start();
  const socket = await connect(`ws://127.0.0.1:${server.port}`);
  t.after(async () => {
    socket.terminate();
    await server.stop();
  });
  assert.equal(server.connectionCount, 1);
  const closed = waitForCloseEvent(socket);

  socket.send(JSON.stringify({ type: "leave-room" }));

  const close = await closed;
  assert.equal(close.code, 1000);
  assert.equal(close.reason, "left-room");
  assert.equal(socket.readyState, WebSocket.CLOSED);
  assert.equal(server.connectionCount, 0);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() after pre-join leave.");
});

test("malformed JSON followed by leave-room is closed normally by the server", async (t) => {
  const server = createCollaborationServer({ port: 0 });
  await server.start();
  const socket = await connect(`ws://127.0.0.1:${server.port}`);
  const messages = createMessageQueue(socket);
  t.after(async () => {
    socket.terminate();
    await server.stop();
  });

  socket.send("{malformed");
  assert.match((await messages.take((message) => message.type === "error")).message, /올바르지 않은 협업 요청/);
  const closed = waitForCloseEvent(socket);

  socket.send(JSON.stringify({ type: "leave-room" }));

  const close = await closed;
  assert.equal(close.code, 1000);
  assert.equal(close.reason, "left-room");
  assert.equal(socket.readyState, WebSocket.CLOSED);
  assert.equal(server.connectionCount, 0);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() after malformed pre-join leave.");
});

test("leave-room followed immediately by create-room cannot create an orphan room", async (t) => {
  const roomStore = new RoomStore({ codeGenerator: () => "AR23PH" });
  const server = createCollaborationServer({ port: 0, roomStore });
  await server.start();
  const socket = await connect(`ws://127.0.0.1:${server.port}`);
  t.after(async () => {
    socket.terminate();
    await server.stop();
  });
  const closed = waitForCloseEvent(socket);

  // Flush both frames together so the server has the create request before leave closes the socket.
  socket._socket.cork();
  const sent = Promise.all([
    sendWithCallback(socket, JSON.stringify({ type: "leave-room" })),
    sendWithCallback(
      socket,
      JSON.stringify({ type: "create-room", initialEvents: [event("must-not-exist")] })
    )
  ]);
  socket._socket.uncork();
  await sent;

  const close = await closed;
  assert.equal(close.code, 1000);
  assert.equal(close.reason, "left-room");
  assert.equal(socket.readyState, WebSocket.CLOSED);
  assert.equal(server.connectionCount, 0);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.throws(() => roomStore.getSnapshot("AR23PH"), /찾을 수 없거나 만료된 방/);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() after back-to-back leave and create.");
});

test("malformed create-room at exact expiry closes the old room before validation", async (t) => {
  let now = 45 * HOUR;
  const roomStore = new RoomStore({ now: () => now, codeGenerator: () => "MF23EX" });
  const server = createCollaborationServer({ port: 0, roomStore, expiryCheckIntervalMs: 60_000 });
  await server.start();
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) {
      socket.terminate();
    }
    await server.stop();
  });
  const endpoint = `ws://127.0.0.1:${server.port}`;

  const teacher = await connect(endpoint);
  sockets.push(teacher);
  const teacherMessages = createMessageQueue(teacher);
  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("expired-room")] }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  sockets.push(student);
  const studentMessages = createMessageQueue(student);
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 2);

  const newcomer = await connect(endpoint);
  sockets.push(newcomer);
  const newcomerMessages = createMessageQueue(newcomer);
  const teacherClosed = waitForClose(teacher);
  const studentClosed = waitForClose(student);
  now += 6 * HOUR;

  newcomer.send(
    JSON.stringify({ type: "create-room", initialEvents: [event("invalid", { title: "가".repeat(81) })] })
  );

  const [teacherEnded, studentEnded] = await Promise.all([
    teacherMessages.take((message) => message.type === "room-ended"),
    studentMessages.take((message) => message.type === "room-ended"),
    teacherClosed,
    studentClosed
  ]);
  assert.equal(teacherEnded.type, "room-ended");
  assert.equal(studentEnded.type, "room-ended");
  const validationError = await newcomerMessages.take((message) => message.type === "error");
  assert.match(validationError.message, /사건 이름 형식/);
  assert.equal(newcomer.readyState, WebSocket.OPEN);
  assert.equal(server.connectionCount, 1);
  assert.throws(() => roomStore.getSnapshot("MF23EX"), /찾을 수 없거나 만료된 방/);

  const newcomerClosed = waitForCloseEvent(newcomer);
  newcomer.send(JSON.stringify({ type: "leave-room" }));
  const close = await newcomerClosed;
  assert.equal(close.code, 1000);
  assert.equal(close.reason, "left-room");
  assert.equal(server.connectionCount, 0);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() after malformed creation expiry cleanup.");
});

test("server closes expired room sockets before reusing their code during creation", async (t) => {
  let now = 40 * HOUR;
  const roomStore = new RoomStore({ now: () => now, codeGenerator: () => "RC23DE" });
  const server = createCollaborationServer({ port: 0, roomStore, expiryCheckIntervalMs: 60_000 });
  await server.start();
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) {
      socket.terminate();
    }
    await server.stop();
  });
  const endpoint = `ws://127.0.0.1:${server.port}`;

  const teacher = await connect(endpoint);
  sockets.push(teacher);
  const teacherMessages = createMessageQueue(teacher);
  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("old-room")] }));
  const firstSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  sockets.push(student);
  const studentMessages = createMessageQueue(student);
  student.send(JSON.stringify({ type: "join-room", code: firstSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 2);
  const teacherClosed = waitForClose(teacher);
  const studentClosed = waitForClose(student);

  const replacementTeacher = await connect(endpoint);
  sockets.push(replacementTeacher);
  const replacementMessages = createMessageQueue(replacementTeacher);
  now += 6 * HOUR;
  replacementTeacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("new-room")] }));

  assert.equal((await teacherMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  assert.equal((await studentMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  await Promise.all([teacherClosed, studentClosed]);
  const replacementSession = await replacementMessages.take((message) => message.type === "room-session");
  assert.equal(replacementSession.session.code, firstSession.session.code);
  assert.deepEqual(replacementSession.session.events.map((candidate) => candidate.id), ["new-room"]);
  assert.equal(server.connectionCount, 1);

  const replacementClosed = waitForClose(replacementTeacher);
  replacementTeacher.send(JSON.stringify({ type: "end-room" }));
  await replacementClosed;
  assert.equal(server.connectionCount, 0);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() after creation-path code reuse.");
});

test("student exit keeps a real WebSocket room alive while teacher exit ends it", async (t) => {
  const roomStore = new RoomStore();
  const server = createCollaborationServer({ port: 0, roomStore });
  await server.start();
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) {
      socket.terminate();
    }
    await server.stop();
  });

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  sockets.push(teacher);
  const teacherMessages = createMessageQueue(teacher);
  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("exit-semantics")] }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");

  const student = await connect(endpoint);
  sockets.push(student);
  const studentMessages = createMessageQueue(student);
  student.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await studentMessages.take((message) => message.type === "room-session");
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 2);

  const studentClosed = waitForCloseEvent(student);
  student.send(JSON.stringify({ type: "leave-room" }));
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 1);
  const studentClose = await studentClosed;
  assert.equal(studentClose.code, 1000);
  assert.equal(studentClose.reason, "left-room");
  assert.equal(student.readyState, WebSocket.CLOSED);
  assert.equal(server.connectionCount, 1);

  const replacement = await connect(endpoint);
  sockets.push(replacement);
  const replacementMessages = createMessageQueue(replacement);
  replacement.send(JSON.stringify({ type: "join-room", code: teacherSession.session.code }));
  await replacementMessages.take((message) => message.type === "room-session");
  await teacherMessages.take((message) => message.type === "presence" && message.presence === 2);
  assert.equal(roomStore.getSnapshot(teacherSession.session.code).presence, 2);

  const teacherClosed = waitForClose(teacher);
  const replacementClosed = waitForClose(replacement);
  teacher.send(JSON.stringify({ type: "leave-room" }));

  assert.equal((await teacherMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  assert.equal((await replacementMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  await Promise.all([teacherClosed, replacementClosed]);
  assert.equal(server.connectionCount, 0);
  assert.throws(() => roomStore.getSnapshot(teacherSession.session.code), /찾을 수 없거나 만료된 방/);
  await resolvesWithin(server.stop(), 1_000, "Expected server.stop() to finish after explicit leave cleanup.");
});

function connect(endpoint) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
}

function sendWithCallback(socket, message) {
  return new Promise((resolve, reject) => {
    socket.send(message, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function waitForClose(socket) {
  if (socket.readyState === WebSocket.CLOSED) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Expected WebSocket connection to close.")), 1_000);
    socket.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

function waitForCloseEvent(socket) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Expected WebSocket connection to close.")), 1_000);
    socket.once("close", (code, reason) => {
      clearTimeout(timeout);
      resolve({ code, reason: reason.toString() });
    });
  });
}

async function resolvesWithin(promise, timeoutMs, message) {
  let timeout;
  try {
    await Promise.race([
      promise,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function createMessageQueue(socket) {
  const messages = [];
  const waiting = [];
  socket.on("message", (data) => {
    const message = JSON.parse(data.toString());
    const waiter = waiting.find((candidate) => candidate.predicate(message));
    if (waiter) {
      waiting.splice(waiting.indexOf(waiter), 1);
      waiter.resolve(message);
      return;
    }
    messages.push(message);
  });

  return {
    take(predicate) {
      const index = messages.findIndex(predicate);
      if (index >= 0) {
        return Promise.resolve(messages.splice(index, 1)[0]);
      }
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          const waiter = waiting.find((candidate) => candidate.resolve === resolve);
          if (waiter) {
            waiting.splice(waiting.indexOf(waiter), 1);
          }
          reject(new Error("Expected server message was not received."));
        }, 1_000);
        waiting.push({
          predicate,
          resolve: (message) => {
            clearTimeout(timeout);
            resolve(message);
          }
        });
      });
    }
  };
}
