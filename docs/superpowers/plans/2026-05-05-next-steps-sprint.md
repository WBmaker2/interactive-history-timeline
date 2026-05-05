# Next Steps Sprint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the five recommended next steps after the first GitHub Pages deployment: public smoke verification, Hong's Vibe Coding Lab archive refresh, teacher UX sprint 2, classroom activity documentation, and collaboration vNext planning.

**Architecture:** Keep the app as a client-side React/Vite tool with localStorage-backed classroom data. Add the second UX sprint through small, typed changes to the event model, form, toolbar, detail panel, lesson pack helpers, tests, and docs; keep external operations such as archive registration out of saved source files except for non-secret run notes.

**Tech Stack:** React 19, TypeScript, Vite 7, Vitest, React Testing Library, GitHub Pages, Hong's Vibe Coding Lab admin registration scripts.

---

## Fixed Decisions

- Group colors use the token set `blue`, `green`, `amber`, `rose`, `violet`, and `slate`.
  - Default group color: `blue`.
  - Invalid imported color tokens fall back to `blue` instead of rejecting the whole JSON.
- Starter lesson packs:
  - `joseon-foundation`: `조선 건국과 제도 정비`, topic `건국과 통치 제도`, range `1392-1469`.
  - `culture-science`: `세종 시대 문화와 과학`, topic `문화와 과학 기술`, range `1420-1446`.
  - `war-diplomacy`: `전쟁과 외교의 변화`, topic `임진왜란부터 병자호란`, range `1592-1636`.
  - `getStarterLessonPacks()` returns these packs in the above display order.
- Teacher guide link uses the deployed-source GitHub URL:
  - `https://github.com/WBmaker2/interactive-history-timeline/blob/main/docs/teacher/classroom-activity-guide.md`
- Hong's Vibe Coding Lab update uses the bundled skill scripts from `$HOME/.codex/skills/hongs-vibe-coding-lab-admin-register/scripts`.
  - Thumbnail capture path: `${TMPDIR:-/tmp}/interactive-history-timeline-thumb.png`.
  - Payload path: `${TMPDIR:-/tmp}/interactive-history-timeline-hvc-payload.json`.
  - The admin password must be supplied only through a transient environment variable or interactive secret context, never written to a repo file or committed document.
  - Payload fields:
    - `title`: `타임머신 슝슝 우리 반 디지털 역사 연표`
    - `summary`: `학생들이 조사한 역사 사건을 입력하고 연도순 흐름을 한눈에 살펴보는 초등 사회 역사 연표 도구입니다.`
    - `url`: `https://wbmaker2.github.io/interactive-history-timeline/`
    - `githubUrl`: `https://github.com/WBmaker2/interactive-history-timeline`
    - `tags`: `["사회", "역사", "디지털 연표", "모둠 활동", "초등"]`
    - `subject`: `사회`
    - `grade`: `5~6학년`
    - `memo`: `조선의 건국부터 병자호란까지 주요 인물과 사건을 학생 조사 결과와 함께 정리할 수 있는 수업용 웹앱입니다.`
    - `thumbnailPath`: `${TMPDIR:-/tmp}/interactive-history-timeline-thumb.png`
    - `thumbnailMode`: `upload`

## File Structure

- Modify: `src/types.ts`
  - Add group metadata to student events and editable event input.
- Modify: `src/lib/timeline.ts`
  - Validate and normalize group name, group color, category, and imported events.
- Modify: `src/lib/timeline.test.ts`
  - Cover group metadata sorting/import validation.
- Modify: `src/lib/storage.ts`
  - Preserve group metadata in saved events.
- Modify: `src/lib/storage.test.ts`
  - Cover localStorage round-trip for group metadata.
- Modify: `src/lib/lessonPack.ts`
  - Support named starter lesson packs.
- Modify: `src/lib/lessonPack.test.ts`
  - Cover lesson pack list and selected pack export.
- Modify: `src/components/EventForm.tsx`
  - Add group controls and edit mode support.
- Modify: `src/components/EventDetailPanel.tsx`
  - Add teacher-only edit/delete actions for student-added events.
- Modify: `src/components/Toolbar.tsx`
  - Add starter lesson pack selection and clearer class reset language.
- Modify: `src/components/TimelineCard.tsx`
  - Surface group metadata on timeline cards.
- Modify: `src/App.tsx`
  - Wire edit, delete, reset, starter pack selection, and status flows.
- Modify: `src/App.test.tsx`
  - Cover add/edit/delete, group display, starter pack selection, and reset behavior.
- Modify: `src/styles.css`
  - Add responsive styles for group controls, edit actions, and starter pack toolbar controls.
- Create: `docs/teacher/classroom-activity-guide.md`
  - Provide a ready-to-use 40-minute classroom flow and teacher checklist.
- Create: `docs/superpowers/specs/2026-05-05-collaboration-vnext.md`
  - Plan the future multi-group/shared timeline version without implementing server sync yet.
- Create: `docs/ops/2026-05-05-public-smoke-and-archive-check.md`
  - Record public URL smoke test, deployment, and archive verification steps without secrets.

## Task 1: Public Smoke And Archive Check

- [x] **Step 1: Verify the public GitHub Pages build**

Run:

```bash
curl -I https://wbmaker2.github.io/interactive-history-timeline/
curl -sS https://wbmaker2.github.io/interactive-history-timeline/ \
  | tee "${TMPDIR:-/tmp}/interactive-history-timeline-pages.html" \
  | rg '<html lang="ko"|<title>타임머신 슝슝 우리 반 디지털 역사 연표</title>|assets/index-.+\\.js|assets/index-.+\\.css'
```

Expected: `HTTP 200`, Korean page title, and current hashed JS/CSS assets.

- [x] **Step 2: Inspect the live app first screen**

Use a browser or a repeatable screenshot script to confirm the first viewport shows the app title, toolbar, teacher summary, input form, timeline, and detail panel.

- [x] **Step 3: Refresh Hong's Vibe Coding Lab archive entry**

Use `hongs-vibe-coding-lab-admin-register` with:

```text
source_url: https://wbmaker2.github.io/interactive-history-timeline/
admin_url: https://hongs-vibe-coding-lab.vercel.app/admin
github_url: https://github.com/WBmaker2/interactive-history-timeline
```

Run:

```bash
HVC_TMP_DIR="${TMPDIR:-/tmp}"
HVC_THUMBNAIL_PATH="$HVC_TMP_DIR/interactive-history-timeline-thumb.png"
HVC_PAYLOAD_PATH="$HVC_TMP_DIR/interactive-history-timeline-hvc-payload.json"

node "$HOME/.codex/skills/hongs-vibe-coding-lab-admin-register/scripts/capture-source-thumbnail.cjs" \
  --source-url "https://wbmaker2.github.io/interactive-history-timeline/" \
  --output "$HVC_THUMBNAIL_PATH"

cat > "$HVC_PAYLOAD_PATH" <<JSON
{
  "title": "타임머신 슝슝 우리 반 디지털 역사 연표",
  "summary": "학생들이 조사한 역사 사건을 입력하고 연도순 흐름을 한눈에 살펴보는 초등 사회 역사 연표 도구입니다.",
  "url": "https://wbmaker2.github.io/interactive-history-timeline/",
  "githubUrl": "https://github.com/WBmaker2/interactive-history-timeline",
  "tags": ["사회", "역사", "디지털 연표", "모둠 활동", "초등"],
  "subject": "사회",
  "grade": "5~6학년",
  "memo": "조선의 건국부터 병자호란까지 주요 인물과 사건을 학생 조사 결과와 함께 정리할 수 있는 수업용 웹앱입니다.",
  "thumbnailPath": "$HVC_THUMBNAIL_PATH",
  "thumbnailMode": "upload"
}
JSON

node "$HOME/.codex/skills/hongs-vibe-coding-lab-admin-register/scripts/register-app-entry.cjs" \
  --admin-url "https://hongs-vibe-coding-lab.vercel.app/admin" \
  --password "$HVC_ADMIN_PASSWORD" \
  --payload "$HVC_PAYLOAD_PATH" \
  --public-url "https://hongs-vibe-coding-lab.vercel.app"
```

Expected: existing entry is updated or a single new entry is created, real screenshot thumbnail is used, and admin/public cards are verified. Do not save the admin password in repo files.

- [x] **Step 4: Document non-secret operational evidence**

Create `docs/ops/2026-05-05-public-smoke-and-archive-check.md` with checked URLs, verification result, and any assumptions.

## Task 2: Teacher UX Sprint 2

- [x] **Step 1: Write failing tests for group metadata and edit/delete**

Add tests that add a student event with group metadata, select it, edit it, delete it after confirmation, and confirm default events do not expose edit/delete actions.

Run:

```bash
npm test -- src/App.test.tsx src/lib/timeline.test.ts src/lib/storage.test.ts
```

Expected: fail until implementation is added.

- [x] **Step 2: Extend event types and validation**

Add optional `groupName`, `groupColor`, and `category` fields to `EventInput` and `TimelineEvent`. Keep year validation at `1300-1700`, require title/description, and allow only approved color tokens for group colors.

Approved group colors are `blue`, `green`, `amber`, `rose`, `violet`, and `slate`. Manual input defaults to `blue`; import normalization falls back to `blue` when the color is missing or invalid.

- [x] **Step 3: Implement add/edit/delete flows**

Use `App.tsx` as the state owner. Editing should populate the form, update the selected student event, and preserve sorted order. Deleting should confirm, remove only student-added events, select the next available event, and clear edit mode.

- [x] **Step 4: Surface group metadata in UI**

Show group name and category on timeline cards and detail panel. Use stable dimensions and responsive wrapping so labels do not resize the timeline unexpectedly.

- [x] **Step 5: Run tests and commit task**

Run:

```bash
npm test
npm run build
```

Expected: all tests and build pass.

## Task 3: Starter Lesson Packs And Reset Polish

- [x] **Step 1: Write failing tests for named starter packs**

Verify `getStarterLessonPacks()` returns multiple Korean classroom packs and `buildStarterLessonPayload(packId)` exports the selected pack sorted by year.

Expected pack IDs and order: `joseon-foundation`, `culture-science`, `war-diplomacy`. Each pack exposes `id`, `title`, `topic`, `yearRange`, and `events`.

- [x] **Step 2: Add toolbar pack selection**

Add a small select control for starter pack choice next to the starter JSON export button. Keep import/export/reset controls accessible and wrapped on mobile.

- [x] **Step 3: Rename reset behavior for classroom clarity**

Use `오늘 수업 초기화` language and confirm that reset clears student-added events, exits edit mode, selects the first default event, and returns to horizontal view.

- [x] **Step 4: Verify app tests and build**

Run:

```bash
npm test
npm run build
```

Expected: all tests and build pass.

## Task 4: Classroom Activity Guide

- [x] **Step 1: Draft teacher guide**

Create `docs/teacher/classroom-activity-guide.md` with target grade/subject, achievement standard, materials, 40-minute flow, group roles, assessment prompts, and troubleshooting.

- [x] **Step 2: Link teacher guide from the app without adding a landing page**

Add a small external-style docs link in the header/toolbar area that opens the guide path on GitHub when deployed users need teacher instructions.

Use `https://github.com/WBmaker2/interactive-history-timeline/blob/main/docs/teacher/classroom-activity-guide.md` as the link target.

- [x] **Step 3: Verify copy and responsive fit**

Run tests/build and check that the new link does not crowd toolbar controls on narrow viewports.

## Task 5: Collaboration vNext Plan

- [x] **Step 1: Create collaboration spec**

Create `docs/superpowers/specs/2026-05-05-collaboration-vnext.md` describing a future shared timeline architecture: teacher room, group join code, realtime sync, conflict handling, export, privacy, and low-complexity MVP boundaries.

- [x] **Step 2: Add a small in-app roadmap note**

Add a concise teacher-facing roadmap note that collaboration is planned, while keeping current version clearly local-device based.

- [x] **Step 3: Final verification and release**

Run:

```bash
npm test
npm run build
git status --short
```

Expected: clean test/build result. Then commit, push, and wait for GitHub Pages deployment success.
