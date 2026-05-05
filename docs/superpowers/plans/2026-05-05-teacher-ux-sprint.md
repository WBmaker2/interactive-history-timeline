# Teacher UX Sprint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add teacher-facing classroom operations improvements to the existing interactive history timeline.

**Architecture:** Keep current React state ownership in `App.tsx`. Add small focused modules for starter lesson data, starter payload construction, and a compact summary component; reuse the existing JSON export/import format instead of adding a new file shape.

**Tech Stack:** React 19, TypeScript, Vite 7, Vitest, React Testing Library, browser File and Blob APIs.

---

## File Structure

- Create: `src/data/sampleClassEvents.ts`
  - Owns starter student-style events.
- Create: `src/lib/lessonPack.ts`
  - Builds starter JSON payload from sample events.
- Create: `src/lib/lessonPack.test.ts`
  - Verifies starter payload shape and sorting.
- Create: `src/components/ClassSummary.tsx`
  - Displays teacher summary metrics.
- Modify: `src/App.tsx`
  - Adds summary component, guarded import, and starter JSON download.
- Modify: `src/App.test.tsx`
  - Covers summary, guarded import, and starter download.
- Modify: `src/components/Toolbar.tsx`
  - Adds starter JSON action.
- Modify: `src/styles.css`
  - Adds responsive summary strip styles and toolbar wrapping polish.

## Task 1: Starter Lesson Payload

- [x] **Step 1: Write failing lesson pack tests**

Run:

```bash
npm test -- src/lib/lessonPack.test.ts
```

Expected: fail because `src/lib/lessonPack.ts` does not exist.

- [x] **Step 2: Implement sample events and payload builder**

Create `sampleClassEvents` and `buildStarterLessonPayload()`.

- [x] **Step 3: Verify lesson pack tests pass**

Run:

```bash
npm test -- src/lib/lessonPack.test.ts
```

Expected: pass.

## Task 2: Teacher Summary and Safer Import

- [x] **Step 1: Write failing App tests**

Add tests for the summary strip and import cancellation.

- [x] **Step 2: Implement summary component and guarded import**

Wire `ClassSummary` into `App.tsx`; ask for confirmation before valid imports replace current student-added events.

- [x] **Step 3: Verify App tests pass**

Run:

```bash
npm test -- src/App.test.tsx
```

Expected: pass.

## Task 3: Starter JSON Download

- [x] **Step 1: Write failing App test**

Add a test that clicks `예시 JSON 받기`, stubs `URL.createObjectURL`, and verifies the status message.

- [x] **Step 2: Add toolbar action and download handler**

Reuse the existing browser download pattern in `App.tsx`.

- [x] **Step 3: Verify full test suite and build**

Run:

```bash
npm test
npm run build
```

Expected: all tests and build pass.
