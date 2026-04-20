# Interactive History Timeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a classroom-ready Vite + React + TypeScript app where students add historical events and see them automatically sorted on an interactive digital timeline.

**Architecture:** The app is a static client-side React application. Pure timeline and storage behavior lives in `src/lib`, default curriculum data lives in `src/data`, and UI is split into focused components for toolbar controls, event input, timeline rendering, cards, and the detail panel. User-created events and view mode persist to `localStorage`; JSON import/export is handled entirely in the browser.

**Tech Stack:** Vite, React, TypeScript, Vitest, React Testing Library, CSS modules via plain `src/styles.css`, browser `localStorage`, browser File APIs.

---

## File Structure

- Create `package.json`: scripts and dependencies for Vite, React, Vitest, and Testing Library.
- Create `index.html`: app shell and root mount point.
- Create `vite.config.ts`: Vite React plugin and Vitest jsdom setup.
- Create `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`: TypeScript settings.
- Create `src/main.tsx`: React root mounting.
- Create `src/App.tsx`: top-level state, event composition, import/export/reset handlers.
- Create `src/styles.css`: responsive layout, timeline styling, form styling, focus states, reduced-motion handling.
- Create `src/types.ts`: shared `TimelineEvent`, `UserTimelineEvent`, `ViewMode`, and import/export payload types.
- Create `src/data/defaultEvents.ts`: 조선 건국부터 병자호란까지 기본 예시 사건.
- Create `src/lib/timeline.ts`: pure helpers for sorting, validation, event creation, import parsing.
- Create `src/lib/timeline.test.ts`: TDD coverage for sorting, validation, import parsing.
- Create `src/lib/storage.ts`: localStorage keys, read/write helpers, export payload builder.
- Create `src/lib/storage.test.ts`: TDD coverage for persistence and corrupted storage fallback.
- Create `src/components/Toolbar.tsx`: view toggle, import/export/reset controls.
- Create `src/components/EventForm.tsx`: student event input and validation display.
- Create `src/components/Timeline.tsx`: horizontal/vertical timeline container.
- Create `src/components/TimelineCard.tsx`: event card button and default badge/image display.
- Create `src/components/EventDetailPanel.tsx`: selected event details and empty state.
- Create `src/App.test.tsx`: integration tests for default rendering, add event, select detail, view toggle, reset.

## Task 1: Project Scaffold

**Files:**
- Create: `package.json`
- Create: `index.html`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `src/main.tsx`
- Create: `src/styles.css`

- [ ] **Step 1: Create baseline project files**

Create `package.json` with scripts:

```json
{
  "name": "interactive-history-timeline",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "preview": "vite preview"
  },
  "dependencies": {
    "@vitejs/plugin-react": "latest",
    "vite": "latest",
    "typescript": "latest",
    "react": "latest",
    "react-dom": "latest"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "latest",
    "@testing-library/react": "latest",
    "@testing-library/user-event": "latest",
    "@types/react": "latest",
    "@types/react-dom": "latest",
    "jsdom": "latest",
    "vitest": "latest"
  }
}
```

Create Vite, TypeScript, and app shell files with a minimal placeholder React app. `src/styles.css` should include base tokens, readable font stack, `button:focus-visible`, `input:focus-visible`, `textarea:focus-visible`, and `@media (prefers-reduced-motion: reduce)`.

- [ ] **Step 2: Install dependencies**

Run: `npm install`

Expected: dependencies install successfully and `package-lock.json` is created.

- [ ] **Step 3: Verify scaffold build**

Run: `npm run build`

Expected: TypeScript and Vite build succeed.

- [ ] **Step 4: Commit scaffold**

```bash
git add package.json package-lock.json index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json src/main.tsx src/styles.css
git commit -m "chore: scaffold React timeline app"
```

## Task 2: Timeline Logic TDD

**Files:**
- Create: `src/types.ts`
- Create: `src/data/defaultEvents.ts`
- Create: `src/lib/timeline.test.ts`
- Create: `src/lib/timeline.ts`

- [ ] **Step 1: Write failing timeline tests**

Create tests for these behaviors:

```ts
import { describe, expect, it } from "vitest";
import { createUserEvent, parseImportedEvents, sortEvents, validateEventInput } from "./timeline";

describe("sortEvents", () => {
  it("sorts events by year and keeps same-year events stable by title", () => {
    const events = [
      { id: "c", year: 1446, title: "훈민정음 반포", description: "반포" },
      { id: "a", year: 1392, title: "조선 건국", description: "건국" },
      { id: "b", year: 1443, title: "훈민정음 창제", description: "창제" }
    ];

    expect(sortEvents(events).map((event) => event.id)).toEqual(["a", "b", "c"]);
  });
});

describe("validateEventInput", () => {
  it("requires year, title, and description", () => {
    expect(validateEventInput({ year: "", title: "", description: "", imageUrl: "" }).ok).toBe(false);
  });

  it("accepts an empty image URL", () => {
    expect(
      validateEventInput({
        year: "1450",
        title: "측우기 정리",
        description: "과학 문화의 발전을 살펴봅니다.",
        imageUrl: ""
      }).ok
    ).toBe(true);
  });
});

describe("parseImportedEvents", () => {
  it("rejects malformed JSON payloads without throwing", () => {
    expect(parseImportedEvents("{bad json").ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/lib/timeline.test.ts`

Expected: FAIL because `src/lib/timeline.ts` does not exist or exported helpers are missing.

- [ ] **Step 3: Implement minimal timeline logic**

Implement:

- `sortEvents(events)` returns a copied sorted array by `year`, then `title`.
- `validateEventInput(input)` returns `{ ok: true, value }` or `{ ok: false, message }`.
- `createUserEvent(input)` creates a stable event object using `crypto.randomUUID()` fallback.
- `parseImportedEvents(text)` parses JSON and accepts either `{ events: [...] }` or a raw event array.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npm test -- src/lib/timeline.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit timeline logic**

```bash
git add src/types.ts src/data/defaultEvents.ts src/lib/timeline.ts src/lib/timeline.test.ts
git commit -m "feat: add timeline event logic"
```

## Task 3: Storage Logic TDD

**Files:**
- Create: `src/lib/storage.test.ts`
- Create: `src/lib/storage.ts`
- Modify: `src/types.ts`

- [ ] **Step 1: Write failing storage tests**

Create tests for these behaviors:

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { buildExportPayload, loadSavedState, saveEvents, saveViewMode } from "./storage";

describe("storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves and loads user events", () => {
    saveEvents([{ id: "u1", year: 1500, title: "사건", description: "설명", source: "user" }]);
    expect(loadSavedState().events).toHaveLength(1);
  });

  it("falls back safely when stored JSON is corrupted", () => {
    localStorage.setItem("historyTimeline:userEvents", "{bad");
    expect(loadSavedState().events).toEqual([]);
  });

  it("builds an export payload with app metadata", () => {
    const payload = buildExportPayload([{ id: "u1", year: 1500, title: "사건", description: "설명", source: "user" }]);
    expect(payload.app).toBe("interactive-history-timeline");
  });
});
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/lib/storage.test.ts`

Expected: FAIL because `src/lib/storage.ts` does not exist or exported helpers are missing.

- [ ] **Step 3: Implement minimal storage logic**

Implement:

- `loadSavedState()`
- `saveEvents(events)`
- `saveViewMode(viewMode)`
- `buildExportPayload(events)`
- constants for storage keys

Use try/catch around parse and write failures so the UI can continue.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npm test -- src/lib/storage.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit storage logic**

```bash
git add src/lib/storage.ts src/lib/storage.test.ts src/types.ts
git commit -m "feat: persist timeline events locally"
```

## Task 4: App Behavior TDD

**Files:**
- Create: `src/App.test.tsx`
- Create: `src/App.tsx`
- Create: `src/components/Toolbar.tsx`
- Create: `src/components/EventForm.tsx`
- Create: `src/components/Timeline.tsx`
- Create: `src/components/TimelineCard.tsx`
- Create: `src/components/EventDetailPanel.tsx`
- Modify: `src/main.tsx`

- [ ] **Step 1: Write failing app integration tests**

Create tests for these behaviors:

```tsx
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders default Joseon history events", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /타임머신 슝슝/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /조선 건국/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /병자호란/ })).toBeInTheDocument();
  });

  it("adds a student event and shows it in year order", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const timeline = screen.getByRole("list", { name: "역사 연표" });
    expect(within(timeline).getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
  });

  it("updates the detail panel when an event is selected", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /훈민정음 창제/ }));

    const detail = screen.getByRole("region", { name: "선택한 사건 상세" });
    expect(within(detail).getByRole("heading", { name: "훈민정음 창제" })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/App.test.tsx`

Expected: FAIL because `src/App.tsx` and components are missing or incomplete.

- [ ] **Step 3: Implement minimal UI behavior**

Implement components with accessible markup:

- `Toolbar`: `button` controls for horizontal/vertical, export, import label/input, reset.
- `EventForm`: labeled inputs with `name`, `autocomplete="off"`, inline error `role="alert"`.
- `Timeline`: `section` with `role="list"` and `aria-label="역사 연표"`.
- `TimelineCard`: `button` card with selected state and image/default badge.
- `EventDetailPanel`: `region` named `선택한 사건 상세`.
- `App`: owns state, combines default and user events, persists user events and view mode.

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npm test -- src/App.test.tsx`

Expected: PASS.

- [ ] **Step 5: Run all tests**

Run: `npm test`

Expected: all tests PASS.

- [ ] **Step 6: Commit UI behavior**

```bash
git add src/App.tsx src/App.test.tsx src/main.tsx src/components
git commit -m "feat: build interactive history timeline UI"
```

## Task 5: Styling, Responsiveness, and Classroom Polish

**Files:**
- Modify: `src/styles.css`
- Modify as needed: `src/components/*.tsx`

- [ ] **Step 1: Apply responsive classroom UI styling**

Style the app with:

- header and toolbar in the first viewport
- left form, center timeline, right detail panel on desktop
- stacked layout below tablet width
- horizontal timeline with scroll-safe cards
- vertical timeline with stable spacing
- visible focus states
- `overflow-wrap: anywhere` for user-generated text
- no `transition: all`
- `@media (prefers-reduced-motion: reduce)`

- [ ] **Step 2: Run build**

Run: `npm run build`

Expected: PASS.

- [ ] **Step 3: Commit styling**

```bash
git add src/styles.css src/components
git commit -m "style: polish classroom timeline layout"
```

## Task 6: Import, Export, and Reset UX

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/Toolbar.tsx`
- Modify: `src/lib/timeline.ts`
- Modify: `src/lib/storage.ts`
- Modify tests as needed first.

- [ ] **Step 1: Add failing behavior tests for import/reset**

Extend `src/App.test.tsx` to verify:

- reset requires confirmation before clearing user events
- invalid imported JSON shows an error and preserves current events

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/App.test.tsx`

Expected: FAIL for missing import/reset edge behavior.

- [ ] **Step 3: Implement import/reset UX**

Implement:

- hidden file input connected to visible import button/label
- `FileReader` JSON parsing path
- import success message
- invalid import error message with existing events preserved
- reset confirmation using `window.confirm`
- export download via `Blob` and temporary object URL

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npm test -- src/App.test.tsx`

Expected: PASS.

- [ ] **Step 5: Run all tests and build**

Run: `npm test && npm run build`

Expected: PASS.

- [ ] **Step 6: Commit import/export/reset**

```bash
git add src/App.tsx src/App.test.tsx src/components/Toolbar.tsx src/lib/timeline.ts src/lib/storage.ts
git commit -m "feat: add timeline import export controls"
```

## Task 7: Browser Verification and Guidelines Review

**Files:**
- Modify as needed after verification.

- [ ] **Step 1: Start dev server**

Run: `npm run dev -- --host 127.0.0.1`

Expected: Vite dev server URL is printed.

- [ ] **Step 2: Verify core flow in browser**

Use browser automation or manual checks:

- app loads with default events
- add event `1450 / 측우기 정리 / 과학 문화의 흐름을 살펴봅니다.`
- event appears on timeline
- click `훈민정음 창제` and detail panel updates
- switch 가로 보기/세로 보기
- reset prompt appears before clearing
- narrow viewport does not overlap controls or text

- [ ] **Step 3: Run Web Interface Guidelines review**

Review UI source against the fetched Web Interface Guidelines:

- `src/App.tsx`
- `src/components/*.tsx`
- `src/styles.css`

Fix issues such as missing labels, missing focus states, images without dimensions/alt, `transition: all`, or overflow-prone text.

- [ ] **Step 4: Run final verification**

Run: `npm test && npm run build`

Expected: PASS.

- [ ] **Step 5: Commit verification fixes**

```bash
git add src
git commit -m "fix: address timeline verification feedback"
```

Skip this commit if no source changes are needed after verification.
