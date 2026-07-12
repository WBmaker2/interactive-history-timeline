# Final Integration Report

Date: 2026-07-12
Branch: `codex/classroom-stability-ux`
Scope: final whole-branch integration findings only

## Summary

- Added one executable built-in event ID source shared by browser TypeScript and Node MJS.
- Rejected built-in IDs in collaboration initial lists and upserts, with authoritative Broadcast/server rollback.
- Preserved import and storage recovery behavior that regenerates reserved IDs instead of rejecting the file.
- Cancelled stale editing when a join replaces the timeline or a connected peer deletes the edited event.
- Added a one-shot initial room replacement callback without duplicate activation from `room-session` plus Promise resolution.
- Validated and sanitized every supported inbound WebSocket server message before mutating session state.
- Added the fourth newest-first update record and stable date-plus-title dialog keys.

## RED Evidence

Tests were added before implementation. The cleaned focused RED runs reproduced only the reviewed product gaps:

```text
$ npm test -- src/collaboration/collaboration.test.ts --reporter=dot
Test Files  1 failed (1)
Tests  16 failed | 30 passed (46)

- all 10 built-in IDs returned null from collaboration validation
- Broadcast room creation resolved with joseon-founded
- reserved Broadcast upsert appeared in the snapshot
- malformed WebSocket room-session resolved instead of rejecting
- valid WebSocket messages retained unknown fields
- malformed/reserved snapshots, invalid presence, and unknown types emitted no protocol errors
- initial room replacement callback was called 0 times

$ npm test -- src/App.test.tsx --reporter=dot
Test Files  1 failed (1)
Tests  4 failed | 48 passed (52)

- update history exposed 3 records instead of 4
- reserved Broadcast upsert reached App state
- join replacement left filters/editing state active
- remote deletion left stale editing values and no cancellation message

$ npm run test:server
tests 20
pass 17
fail 3

- RoomStore accepted a reserved initial event
- WebSocket server returned room-session for a reserved initial event
- reserved upsert produced a normal snapshot instead of rollback plus Korean error
```

## Focused GREEN Evidence

```text
$ npm test -- src/collaboration/collaboration.test.ts --reporter=dot
Test Files  1 passed (1)
Tests  46 passed (46)

$ npm test -- src/App.test.tsx --reporter=dot
Test Files  1 passed (1)
Tests  52 passed (52)

$ npm run test:server
tests 20
pass 20
fail 0

$ npm run test:e2e -- --project=desktop --project=mobile --grep "update history"
2 passed (2.8s)
```

The App tests include real fake-BroadcastChannel integration for reserved-ID rejection, join while editing with active filters, and connected remote deletion during edit. The full storage/import suites continue to prove reserved IDs are regenerated locally.

## Final Gate

```text
$ npm audit
found 0 vulnerabilities

$ npm run test:server
tests 20
pass 20
fail 0

$ npm test
Test Files  7 passed (7)
Tests  166 passed (166)

$ npm run build
tsc -b && vite build
57 modules transformed
dist/index.html                   0.94 kB | gzip:  0.61 kB
dist/assets/index-BVmVEYhJ.css   21.99 kB | gzip:  5.14 kB
dist/assets/index-CPfQAR9M.js   247.44 kB | gzip: 77.58 kB
built in 419ms

$ npm run test:e2e
Running 14 tests using 1 worker
1 skipped
13 passed (11.3s)

$ git diff --check
(no output; exit 0)
```

## Visual Check

Real Chromium used the main agent's existing Vite server at `127.0.0.1:5173`; it was not restarted or stopped.

- Desktop 1440x900: dialog bounds were left 400, right 1040, top 110, bottom 790. Four records rendered in order, the close button held focus, and document overflow was false.
- Mobile 390x844: dialog bounds were left 19, right 371, top 82, bottom 762. The fourth record remains reachable through internal dialog scrolling, the close button held focus, and document overflow was false.
- Both views ended at `/interactive-history-timeline/` and showed dates `2026-07-12, 2026-07-12, 2026-05-05, 2026-04-20`.
- Full E2E retained the mobile add-select-edit flow, desktop/mobile filters and year gaps, starter-pack duplicate-key guard, image fallback, and two-page Broadcast sync.

Temporary screenshots and `test-results/.last-run.json` were removed. No worktree-owned Playwright process or port 4173 listener remained. The main Vite listener on port 5173 remained untouched.

## Changed Files

- `.superpowers/sdd/final-integration-report.md`
- `e2e/classroom-flow.spec.ts`
- `server/collaboration-server.mjs`
- `server/roomStore.mjs`
- `server/roomStore.test.mjs`
- `shared/defaultEventIds.mjs`
- `shared/defaultEventIds.d.mts`
- `shared/eventPolicy.mjs`
- `src/App.test.tsx`
- `src/App.tsx`
- `src/collaboration/collaboration.test.ts`
- `src/collaboration/protocol.ts`
- `src/collaboration/useCollaboration.ts`
- `src/collaboration/webSocketTransport.ts`
- `src/components/UpdateHistory.tsx`
- `src/data/appUpdates.ts`
- `src/data/defaultEvents.ts`
- `src/lib/storage.ts`

## Residual Risk

- BroadcastChannel remains same-origin and same-browser only; it is not a multi-device transport.
- The WebSocket client now rejects malformed and unknown inbound protocol messages, but production WSS authentication, TLS, availability, and protocol-version rollout remain operator responsibilities.
- The bundled room server remains ephemeral in memory with the existing six-hour expiry; no persistence or recovery was added in this bounded fix.
