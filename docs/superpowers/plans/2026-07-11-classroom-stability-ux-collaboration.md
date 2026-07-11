# Classroom Stability, UX, and Collaboration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 데이터 손실과 가져오기 충돌을 막고, 모바일 수업 동선을 재구성하며, 시간 간격이 읽히는 연표와 이미지·필터·실시간 교사방 협업을 완성한다.

**Architecture:** 현재 React 단일 페이지 구조와 기본 사건/학생 사건 분리를 유지한다. 순수 데이터 로직은 `src/lib`, 화면 상태와 접근성 이동은 작은 hook과 component로 분리하고, 협업은 transport 인터페이스 아래 BroadcastChannel과 선택적 WebSocket 서버를 둔다. GitHub Pages의 정적 앱은 계속 독립 실행되며, WebSocket URL이 없을 때도 같은 브라우저 탭 간 협업 시연이 가능하다.

**Tech Stack:** React 19, TypeScript 5.9, Vite 7, Vitest, Testing Library, Playwright, browser localStorage/BroadcastChannel, Node.js `ws`

## Global Constraints

- 사용자 UI와 오류 문구는 한국어 존댓말을 사용한다.
- 대상은 초등 5~6학년 사회 역사 수업이며 기본 사건은 읽기 전용으로 유지한다.
- GitHub Pages base path `/interactive-history-timeline/`와 정적 단독 실행을 유지한다.
- 기존 localStorage 배열 형식과 schema version 1 JSON을 읽을 수 있어야 한다.
- 새 export/storage schema version은 숫자 `2`다.
- 가져오기 최대 크기는 `1_000_000` bytes, 최대 사건 수는 `200`개다.
- 제목은 `80`자, 설명은 `1_000`자, 모둠명과 카테고리는 각각 `30`자로 제한한다.
- 이미지 파일은 JPEG, PNG, WebP만 허용하며 원본 최대 `5 MB`, 저장용 결과 최대 `180 KB`다.
- 기본 사건 ID와 학생 사건 ID는 전체 연표에서 항상 유일해야 한다.
- 모바일 기준점은 `760px`이며 입력·연표·상세를 탭으로 전환하고 상태 변경 후 적절한 패널과 초점으로 이동한다.
- 연표는 연도순을 유지하면서 사건 사이의 실제 연도 차이를 간격 또는 간격 라벨로 전달한다.
- 협업 room code는 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` 문자 집합의 6자리 코드다.
- 외부 협업 서버가 없을 때 BroadcastChannel transport를 사용하고, `VITE_COLLAB_WS_URL`이 있으면 WebSocket transport를 사용한다.
- 새 동작은 TDD로 구현하며 구현 전 실패 테스트와 구현 후 통과 테스트를 보고서에 남긴다.
- 기존 기능과 테스트를 깨뜨리지 않으며 각 작업 끝에 전체 `npm test`와 `npm run build`를 한 번 실행한다.

---

### Task 1: Import Integrity, Persistence Safety, and Toolchain Patches

**Files:**
- Modify: `src/types.ts`
- Modify: `src/lib/timeline.ts`
- Modify: `src/lib/timeline.test.ts`
- Modify: `src/lib/storage.ts`
- Modify: `src/lib/storage.test.ts`
- Modify: `src/lib/lessonPack.ts`
- Modify: `src/lib/lessonPack.test.ts`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Produces: `EXPORT_SCHEMA_VERSION`, `IMPORT_LIMITS`, `parseImportedEvents(text, reservedIds?)`, `SaveResult`, versioned `ExportPayload`.
- Produces: starter packs containing only supplemental student events whose IDs cannot collide with `defaultEvents`.
- Consumes: existing `defaultEvents`, `createUserEvent`, `buildExportPayload`.

- [ ] **Step 1: Write failing import and starter-pack tests**

Add tests proving reserved and repeated IDs are regenerated, an unsupported app/version and oversized payload are rejected, field limits are enforced, and every starter payload ID is disjoint from all default IDs.

```ts
const reserved = new Set(["joseon-founded"]);
const result = parseImportedEvents(JSON.stringify({
  app: "interactive-history-timeline",
  version: 2,
  events: [
    { id: "joseon-founded", year: 1450, title: "A", description: "설명", source: "user" },
    { id: "same", year: 1451, title: "B", description: "설명", source: "user" },
    { id: "same", year: 1452, title: "C", description: "설명", source: "user" }
  ]
}), reserved);
expect(result.ok).toBe(true);
if (result.ok) {
  expect(new Set(result.value.map((event) => event.id)).size).toBe(3);
  expect(result.value.some((event) => event.id === "joseon-founded")).toBe(false);
}
```

- [ ] **Step 2: Run focused tests and capture RED evidence**

Run: `npm test -- src/lib/timeline.test.ts src/lib/lessonPack.test.ts`

Expected: FAIL because version/limits/reserved ID handling do not exist and starter packs preserve default IDs.

- [ ] **Step 3: Implement schema, limits, and unique ID normalization**

Use these exported contracts:

```ts
export const EXPORT_SCHEMA_VERSION = 2;
export const IMPORT_LIMITS = {
  maxBytes: 1_000_000,
  maxEvents: 200,
  title: 80,
  description: 1_000,
  groupName: 30,
  category: 30,
  imageSource: 300_000
} as const;

export type ExportPayload = {
  app: "interactive-history-timeline";
  version: 2;
  exportedAt: string;
  events: UserTimelineEvent[];
};

export function parseImportedEvents(
  text: string,
  reservedIds: ReadonlySet<string> = new Set()
): Result<UserTimelineEvent[]>;
```

Accept legacy arrays and versionless app payloads. Reject a present foreign `app` or a present version other than `1` or `2`. Regenerate any blank, repeated, or reserved ID. Change starter packs so `joseon-foundation` and `culture-science` contain the three supplemental science/culture samples and `war-diplomacy` contains `sample-myeongnyang`; do not copy built-in default events into a student payload.

- [ ] **Step 4: Write failing persistence tests**

Add tests for legacy array migration, schema v2 storage, corrupt data warning, and quota failure.

```ts
vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
  throw new DOMException("quota", "QuotaExceededError");
});
expect(saveEvents(sampleEvents)).toEqual({ ok: false, reason: "write-failed" });
```

- [ ] **Step 5: Implement explicit storage results and persistent warning UI**

Use:

```ts
export type SaveResult =
  | { ok: true }
  | { ok: false; reason: "write-failed" };

type SavedEventsEnvelope = {
  version: 2;
  events: UserTimelineEvent[];
};
```

`loadSavedState()` must expose `loadWarning?: "corrupt-events"`. `App` must show a persistent alert when load or save fails and offer the existing JSON export action as backup. A normal add success message must not hide this warning.

- [ ] **Step 6: Patch vulnerable development tools**

Run: `npm install -D vite@7.3.6 vitest@3.2.7`

Run: `npm audit`

Expected: no critical/high vulnerabilities with a fix available in the selected dependency range.

- [ ] **Step 7: Verify GREEN and commit**

Run: `npm test`

Run: `npm run build`

Expected: all tests pass with no React duplicate-key warning; production build succeeds.

Commit: `fix: protect timeline imports and saved work`

---

### Task 2: Mobile Workspace, Teacher Tools, and Direct Lesson Packs

**Files:**
- Create: `src/components/MobileWorkspaceNav.tsx`
- Create: `src/components/StatusToast.tsx`
- Modify: `src/components/Toolbar.tsx`
- Modify: `src/components/EventForm.tsx`
- Modify: `src/components/ClassSummary.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: safe starter packs and storage warning from Task 1.
- Produces: `MobileWorkspaceTab = "input" | "timeline" | "detail"`, `onApplyStarter(packId)` and ref-driven focus navigation.

- [ ] **Step 1: Write failing mobile workflow and direct-pack tests**

Test that adding switches the active mobile panel to timeline, selecting switches to detail, editing switches to input and focuses the year field, optional fields are collapsed initially, and applying a starter pack adds its supplemental events without download/upload.

```ts
await user.click(screen.getByRole("button", { name: "사건 수정" }));
expect(screen.getByRole("tab", { name: "입력" })).toHaveAttribute("aria-selected", "true");
expect(screen.getByLabelText("연도")).toHaveFocus();
```

- [ ] **Step 2: Run focused tests and capture RED evidence**

Run: `npm test -- src/App.test.tsx`

Expected: FAIL because mobile tabs, focus transfer, optional disclosure, and direct lesson-pack application do not exist.

- [ ] **Step 3: Implement mobile tab navigation and focus transitions**

Use:

```ts
export type MobileWorkspaceTab = "input" | "timeline" | "detail";
```

`MobileWorkspaceNav` uses `role="tablist"`; each button uses `role="tab"`, `aria-selected`, and `aria-controls`. On add, activate timeline and focus the new card. On select, activate detail and focus its heading. On edit, activate input and focus year. On desktop all three panels stay visible.

- [ ] **Step 4: Recompose the header and teacher controls**

Keep the title, one-sentence class context, view mode, and mobile workspace tabs immediately visible. Put guide, collaboration data note, import/export/reset, lesson-pack selection, and backup actions inside a collapsible `교사 도구` section. The toolbar must use content width on desktop and full width only on mobile.

- [ ] **Step 5: Simplify form and add visual group swatches**

Keep year/title/description visible. Put image, group, category, and color inside `<details>` labelled `모둠·이미지 추가 정보`. Replace the color `<select>` with six labelled radio swatches while keeping an accessible text label for each color.

- [ ] **Step 6: Implement direct starter-pack application and toast feedback**

`onApplyStarter(packId)` replaces student events after confirmation when needed, selects the first added event, and moves to timeline. Keep JSON download as a secondary teacher action. `StatusToast` is fixed near the viewport edge on mobile, has `role="status"` or `role="alert"`, a close button, and auto-dismisses success/neutral messages after 4 seconds while errors remain until dismissed.

- [ ] **Step 7: Verify responsive layout and commit**

Run: `npm test`

Run: `npm run build`

Expected: tests pass; at 390x844 the active work panel appears in the first viewport after the compact header; at 1185px the title and toolbar do not compete for width.

Commit: `feat: streamline classroom workspace flows`

---

### Task 3: Time-Gap Timeline, Search, and Filters

**Files:**
- Create: `src/lib/timelineView.ts`
- Create: `src/lib/timelineView.test.ts`
- Create: `src/components/TimelineFilters.tsx`
- Modify: `src/components/Timeline.tsx`
- Modify: `src/components/TimelineCard.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: combined default and student events from `App`.
- Produces: `filterTimelineEvents(events, filters)` and `buildTimelineItems(events)` with explicit gap metadata.

- [ ] **Step 1: Write failing pure timeline-view tests**

Use:

```ts
export type TimelineFilters = {
  query: string;
  groupName: string;
  category: string;
};

export type TimelineItem = {
  event: TimelineEvent;
  yearsFromPrevious: number | null;
  visualGapPx: number;
};
```

Assert Korean title/description search, group/category filtering, case-insensitive matching, empty-filter pass-through, and a larger visual gap for 1446→1592 than 1398→1400. Clamp visual gaps to `24..180px`.

- [ ] **Step 2: Run focused tests and capture RED evidence**

Run: `npm test -- src/lib/timelineView.test.ts`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement filtering and gap calculation**

Use a deterministic square-root scale:

```ts
const visualGapPx = Math.round(Math.min(180, Math.max(24, 18 + Math.sqrt(yearsFromPrevious) * 12)));
```

The first event has `yearsFromPrevious: null` and `visualGapPx: 0`.

- [ ] **Step 4: Implement filter controls and empty state**

Add a search field labelled `사건 검색`, and category/group selects derived from current events. Show `필터 초기화` only when a filter is active. If no event matches, display a clear empty state without clearing the user's data.

- [ ] **Step 5: Render readable time gaps in both orientations**

For horizontal view, each card item receives a CSS custom property `--timeline-gap` and a connector label such as `146년 뒤`; do not show a label for a zero-year gap. For vertical view, show the same label between cards and use spacing derived from `visualGapPx` with a smaller mobile clamp. Add an accessible summary such as `이전 사건에서 146년 뒤`.

- [ ] **Step 6: Verify and commit**

Run: `npm test`

Run: `npm run build`

Expected: all tests pass; filtering never mutates source events; large time gaps are visibly and textually distinguishable.

Commit: `feat: show historical gaps and timeline filters`

---

### Task 4: Safe Image Uploads, Fallbacks, and Visual Accessibility

**Files:**
- Create: `src/lib/imageProcessing.ts`
- Create: `src/lib/imageProcessing.test.ts`
- Create: `src/components/EventImage.tsx`
- Modify: `src/components/EventForm.tsx`
- Modify: `src/components/TimelineCard.tsx`
- Modify: `src/components/EventDetailPanel.tsx`
- Modify: `src/lib/timeline.ts`
- Modify: `src/lib/timeline.test.ts`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`

**Interfaces:**
- Produces: `validateImageFile(file)`, `compressImageFile(file, options?)`, reusable `EventImage` fallback.
- Consumes: Task 1 image-source length limit and Task 2 optional form section.

- [ ] **Step 1: Write failing file validation and fallback tests**

Test JPEG/PNG/WebP acceptance, SVG/GIF/oversize rejection, raster data URL validation, and `EventImage` switching to the history badge after an image error.

```ts
expect(validateImageFile(new File(["x"], "x.svg", { type: "image/svg+xml" }))).toEqual({
  ok: false,
  message: "JPEG, PNG, WebP 이미지만 사용할 수 있습니다."
});
```

- [ ] **Step 2: Run focused tests and capture RED evidence**

Run: `npm test -- src/lib/imageProcessing.test.ts src/lib/timeline.test.ts src/App.test.tsx`

Expected: FAIL because upload processing and fallback component do not exist and data URLs are rejected.

- [ ] **Step 3: Implement raster validation and canvas compression**

`validateImageFile` enforces MIME and `5 * 1024 * 1024` bytes. `compressImageFile` constrains the image to 1280x720, emits WebP when supported and JPEG otherwise, decreases quality from 0.82 in 0.08 steps, and reduces dimensions by 15% until the encoded payload is at most `180 * 1024` bytes. If it cannot reach the limit, return a Korean error result rather than storing it.

- [ ] **Step 4: Add file/paste input with preview**

Keep external URL as an advanced alternative. The visible primary media action is `이미지 파일 선택`; show preview, remove button, processing status, and accepted formats. Store the compressed raster data URL in `EventInput.imageUrl` so existing export/import remains portable.

- [ ] **Step 5: Replace direct `<img>` rendering with EventImage**

`EventImage` sets `referrerPolicy="no-referrer"`, lazy-loads card images, and switches to the `史` badge after `onError`. It resets its error state when `src` changes. Use empty alt only when adjacent text already gives the exact same event name; the detail image keeps a meaningful alt.

- [ ] **Step 6: Apply contrast and focus polish**

Darken the primary action background so white text reaches at least 4.5:1 contrast. Add consistent `:focus-visible` treatment for links, selects, details summary, radio swatches, and mobile tabs. Preserve reduced-motion behavior.

- [ ] **Step 7: Verify and commit**

Run: `npm test`

Run: `npm run build`

Expected: tests pass; broken images never show the browser broken-image icon; uploaded images survive export/import and reload within limits.

Commit: `feat: add safe classroom image handling`

---

### Task 5: Teacher Rooms and Real-Time Collaboration

**Files:**
- Create: `src/collaboration/protocol.ts`
- Create: `src/collaboration/transport.ts`
- Create: `src/collaboration/broadcastTransport.ts`
- Create: `src/collaboration/webSocketTransport.ts`
- Create: `src/collaboration/useCollaboration.ts`
- Create: `src/collaboration/collaboration.test.ts`
- Create: `src/components/CollaborationPanel.tsx`
- Create: `server/roomStore.mjs`
- Create: `server/roomStore.test.mjs`
- Create: `server/collaboration-server.mjs`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `.env.example`

**Interfaces:**
- Produces: `CollaborationTransport`, room protocol, `useCollaboration`, in-memory WebSocket server.
- Consumes: normalized `UserTimelineEvent[]` and all data limits from Tasks 1 and 4.

- [ ] **Step 1: Write failing room-store and transport tests**

Use these protocol contracts:

```ts
export type CollaborationRole = "teacher" | "student";
export type CollaborationStatus = "idle" | "connecting" | "connected" | "error";

export type EventOperation =
  | { type: "event-upsert"; opId: string; clientId: string; updatedAt: number; event: UserTimelineEvent }
  | { type: "event-delete"; opId: string; clientId: string; updatedAt: number; eventId: string };

export interface CollaborationTransport {
  createRoom(initialEvents: UserTimelineEvent[]): Promise<RoomSession>;
  joinRoom(code: string): Promise<RoomSession>;
  publish(operation: EventOperation): void;
  subscribe(listener: (message: ServerMessage) => void): () => void;
  leave(): void;
}
```

Test 6-character codes, create/join, snapshot delivery, presence count, duplicate op suppression, last-write-wins by `updatedAt` then `clientId`, delete tombstones, teacher-only room end, and malformed/oversized event rejection.

- [ ] **Step 2: Run focused tests and capture RED evidence**

Run: `node --test server/roomStore.test.mjs`

Run: `npm test -- src/collaboration/collaboration.test.ts`

Expected: FAIL because room store and transports do not exist.

- [ ] **Step 3: Implement pure room store and WebSocket server**

Use `ws` and default port `8787`. Rooms expire after 6 idle hours. Keep teacher token server-side in room state and return it only to the creating connection. Validate every incoming operation with the same year, length, count, unique-ID, and image limits as the client before applying it. Broadcast snapshots and presence changes after accepted operations. Never persist student names or free-form identity metadata.

- [ ] **Step 4: Implement BroadcastChannel and WebSocket transports**

BroadcastChannel name format: `history-timeline-room:${CODE}`. WebSocket endpoint comes from `import.meta.env.VITE_COLLAB_WS_URL`. `createCollaborationTransport()` selects WebSocket when configured and BroadcastChannel otherwise. All transports expose the same messages and cleanup behavior.

- [ ] **Step 5: Implement collaboration hook with feedback-loop protection**

The hook diffs the previous and next student-event arrays into upsert/delete operations, suppresses operations while applying a remote snapshot, and exposes room code, role, presence, status, error, `createRoom`, `joinRoom`, `leaveRoom`, and `endRoom`. Joining replaces local student events only after explicit confirmation when local events exist.

- [ ] **Step 6: Implement teacher-room UI**

Inside `교사 도구`, add `협업 연표` with `방 만들기`, six-character join-code input, `참여`, connection/presence status, code copy, leave, and teacher-only end controls. Clearly label BroadcastChannel mode as `이 브라우저에서 시연` and WebSocket mode as `여러 기기 연결`. Do not claim multi-device connectivity when no WebSocket URL is configured.

- [ ] **Step 7: Add server scripts and environment example**

Add:

```json
{
  "scripts": {
    "collab:server": "node server/collaboration-server.mjs",
    "test:server": "node --test server/*.test.mjs"
  },
  "dependencies": {
    "ws": "^8.18.3"
  }
}
```

`.env.example` contains `VITE_COLLAB_WS_URL=ws://127.0.0.1:8787` with no secrets.

- [ ] **Step 8: Verify real-time behavior and commit**

Run: `npm run test:server`

Run: `npm test`

Run: `npm run build`

Expected: two same-origin pages can create/join a BroadcastChannel room and synchronize add/edit/delete; the WebSocket server passes protocol tests and accepts multiple clients.

Commit: `feat: add teacher rooms and realtime collaboration`

---

### Task 6: Browser Regression Gate, Documentation, and Release Readiness

**Files:**
- Create: `src/data/appUpdates.ts`
- Create: `src/components/UpdateHistory.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`
- Create: `playwright.config.ts`
- Create: `e2e/classroom-flow.spec.ts`
- Create: `e2e/collaboration.spec.ts`
- Create: `README.md`
- Create: `docs/teacher/collaboration-server-guide.md`
- Modify: `.github/workflows/pages.yml`
- Modify: `.gitignore`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: complete application and collaboration server.
- Produces: visible update-history dialog, reproducible desktop/mobile release gate, and operator documentation.

- [ ] **Step 1: Write failing update-history tests**

Create a small `업데이트 내역` button in the compact header utility area. It opens an accessible dialog with these records in newest-first order:

```ts
export const APP_UPDATES = [
  {
    date: "2026-07-12",
    kind: "개선",
    title: "수업 안정성·모바일·협업 개선",
    details: ["안전한 저장과 가져오기", "모바일 작업 탭과 시간 간격", "이미지 처리와 교사방 협업"]
  },
  {
    date: "2026-05-05",
    kind: "개선",
    title: "교사용 수업 운영 개선",
    details: ["사건 수정·삭제", "모둠 정보와 수업 주제팩", "교사용 수업 가이드"]
  },
  {
    date: "2026-04-20",
    kind: "개발",
    title: "디지털 역사 연표 첫 버전",
    details: ["사건 입력과 연도순 정렬", "가로·세로 연표", "JSON 저장과 불러오기"]
  }
] as const;
```

Test button/dialog semantics, exact three dates, newest-first order, close button, Escape close, focus restoration, and mobile no-overflow behavior.

- [ ] **Step 2: Run update-history tests and capture RED evidence**

Run: `npm test -- src/App.test.tsx`

Expected: FAIL because update history data and dialog do not exist.

- [ ] **Step 3: Implement update-history button and dialog**

Use the native `<dialog>` element with an accessible heading, a familiar close icon with `aria-label="업데이트 내역 닫기"`, focus trap supplied by the browser, and focus restoration to the trigger after close. Keep the trigger visually small but at least 40px high, and ensure it does not compete with the primary student workflow. Add a README maintenance note that every future app modification must append a concise dated record to `APP_UPDATES`.

- [ ] **Step 4: Write browser tests before adding their supporting configuration**

Cover:

```ts
test("mobile add-select-edit flow keeps the active panel visible", async ({ page }) => {});
test("starter pack application emits no duplicate-key console error", async ({ page }) => {});
test("filters and year-gap labels remain usable on desktop and mobile", async ({ page }) => {});
test("two pages synchronize an event through BroadcastChannel", async ({ context }) => {});
test("broken remote images fall back to the history badge", async ({ page }) => {});
test("update history opens, lists dated releases, and restores focus", async ({ page }) => {});
```

Each test must assert no horizontal document overflow and no unexpected console error.

- [ ] **Step 5: Run browser tests and capture RED evidence**

Run: `npm run test:e2e`

Expected: FAIL because Playwright configuration and supporting script do not exist.

- [ ] **Step 6: Add Playwright and CI release gate**

Install `@playwright/test` as a dev dependency. Configure Chromium, base URL `/interactive-history-timeline/`, desktop 1440x900 and mobile 390x844 projects, screenshot on failure, and a Vite web server. Add `test:e2e` to package scripts. In Pages CI, install Chromium and run e2e after unit tests and build before artifact upload.

- [ ] **Step 7: Add project and collaboration documentation**

`README.md` must include purpose, local setup, all scripts, storage/import limits, direct lesson packs, image handling, update-history maintenance rule, GitHub Pages behavior, BroadcastChannel limits, WebSocket environment setup, and links to teacher guides. `collaboration-server-guide.md` must explain local server start, `VITE_COLLAB_WS_URL`, TLS/WSS requirement for HTTPS Pages, ephemeral in-memory rooms, six-hour expiry, privacy limits, and production deployment responsibilities.

- [ ] **Step 8: Ignore generated browser artifacts**

Add `.playwright-mcp/`, `playwright-report/`, `test-results/`, and `blob-report/` to `.gitignore`.

- [ ] **Step 9: Run the complete release gate and commit**

Run: `npm audit`

Run: `npm run test:server`

Run: `npm test`

Run: `npm run build`

Run: `npm run test:e2e`

Run: `git diff --check`

Expected: all commands pass, browser console output is clean, and the worktree contains only intentional committed changes.

Commit: `test: add classroom release gate and guides`
