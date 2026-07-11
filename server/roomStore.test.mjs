import assert from "node:assert/strict";
import test from "node:test";
import { WebSocket } from "ws";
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

test("creates six-character rooms and gives joined students the current snapshot and presence", () => {
  const store = new RoomStore({ codeGenerator: () => "AB12CD", tokenGenerator: () => "teacher-secret" });
  const teacher = store.createRoom([event("first")]);

  assert.match(teacher.code, /^[A-Z0-9]{6}$/);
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
  const store = new RoomStore({ codeGenerator: () => "LWW123" });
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
  const store = new RoomStore({ codeGenerator: () => "DEL123" });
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
  const store = new RoomStore({ codeGenerator: () => "END123", now: () => now });
  const teacher = store.createRoom([]);
  const student = store.joinRoom(teacher.code);

  assert.deepEqual(store.endRoom(teacher.code, student), { ended: false, reason: "teacher-only" });
  assert.deepEqual(store.endRoom(teacher.code, teacher), { ended: true });
  assert.throws(() => store.joinRoom(teacher.code), /찾을 수 없거나 만료된 방/);

  const expiringTeacher = store.createRoom([]);
  now += 6 * HOUR + 1;
  assert.throws(() => store.joinRoom(expiringTeacher.code), /찾을 수 없거나 만료된 방/);
});

test("rejects malformed, duplicate-ID, and oversized event data without changing the room", () => {
  const store = new RoomStore({ codeGenerator: () => "SAFE12" });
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

  assert.deepEqual(rejected, { accepted: false, reason: "invalid-operation" });
  assert.deepEqual(store.getSnapshot(teacher.code).events.map((candidate) => candidate.id), ["kept"]);
});

test("WebSocket server gives multiple clients snapshots, keeps teacher authority private, and closes a room", async (t) => {
  const server = createCollaborationServer({ port: 0 });
  await server.start();
  t.after(async () => server.stop());

  const endpoint = `ws://127.0.0.1:${server.port}`;
  const teacher = await connect(endpoint);
  const teacherMessages = createMessageQueue(teacher);
  t.after(() => teacher.close());

  teacher.send(JSON.stringify({ type: "create-room", initialEvents: [event("server-first")] }));
  const teacherSession = await teacherMessages.take((message) => message.type === "room-session");
  assert.match(teacherSession.session.code, /^[A-Z0-9]{6}$/);
  assert.equal(teacherSession.session.role, "teacher");
  assert.equal(typeof teacherSession.session.teacherToken, "string");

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
      operation: operation("server-second", 10, "student-client", { title: "서버 동기화 사건" })
    })
  );
  const teacherSnapshot = await teacherMessages.take(
    (message) => message.type === "snapshot" && message.events.some((candidate) => candidate.id === "server-second")
  );
  assert.equal(teacherSnapshot.events.length, 2);

  student.send(JSON.stringify({ type: "end-room" }));
  assert.match((await studentMessages.take((message) => message.type === "error")).message, /교사/);

  teacher.send(JSON.stringify({ type: "end-room" }));
  assert.equal((await teacherMessages.take((message) => message.type === "room-ended")).type, "room-ended");
  assert.equal((await studentMessages.take((message) => message.type === "room-ended")).type, "room-ended");
});

function connect(endpoint) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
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
