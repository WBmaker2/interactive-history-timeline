# Task 2 Report: Mobile Workspace, Teacher Tools, and Direct Lesson Packs

## Scope

Implemented the classroom workspace restructure while preserving Task 1 contracts:

- Student events remain separate from reserved default events.
- Starter packs apply only their supplemental student events.
- Storage remains schema v2 and is requested only after an explicit user-event change.
- This task does not add filters, image-file processing, or collaboration.

## TDD Evidence

1. Added mobile workflow, optional-field, radio-swatch, and direct-starter-pack tests in `src/App.test.tsx`.
2. Ran `npm test -- src/App.test.tsx` before production implementation.
3. RED result: 5 new tests failed because the optional disclosure, mobile tabs/focus transfer, teacher tools, and direct pack action did not yet exist.
4. Implemented the smallest components and state transitions needed for those workflows.
5. Re-ran the focused test: 29/29 passed.

## Implementation

- Added `MobileWorkspaceNav` with accessible `tablist`/`tab` semantics, `aria-selected`, `aria-controls`, roving arrow-key focus, and the `MobileWorkspaceTab` type.
- Added ref-driven focus transitions: successful add focuses the selected timeline card, selection focuses the detail heading, and edit focuses the year field.
- Kept all three workspace panels visible on desktop; mobile shows only the selected panel.
- Moved guide, storage/collaboration note, pack controls, import/export, and reset into a collapsed `교사 도구` section.
- Added direct starter-pack application with replacement confirmation when student events already exist, selected first added event, timeline activation, storage request, and toast feedback. JSON download remains available as a secondary action.
- Kept year/title/description visible; moved image, group, category, and color into collapsed `모둠·이미지 추가 정보`.
- Replaced the color select with six labelled radio swatches.
- Added `StatusToast`: success and neutral messages dismiss after four seconds, errors remain until dismissed, and mobile toasts are fixed at the viewport edge.

## Verification

- Focused test: `npm test -- src/App.test.tsx` -> 29/29 passed.
- Full suite: `npm test` -> 70/70 passed.
- Production build: `npm run build` -> passed.
- Browser check at 390x844: compact header, mobile tabs, summary, and active input panel are visible in the first viewport.
- Browser check at 1185x900: title and teacher controls do not compete for width; input, timeline, and detail panels remain visible together.

## Self Review

- Reviewed the diff for the Task 1 persistence contract: direct packs call `requestEventsSave()` only after a confirmed application and never alter default events.
- Reviewed focus behavior against the requested add/select/edit sequence.
- Ran `git diff --check`; no whitespace errors.

## Concerns

None identified. The temporary local dev server and Playwright captures were removed after visual verification.

## Review Fix: Destructive Starter-Pack Safety Coverage

Added two regression tests for starter-pack replacement when student events already exist:

- Cancellation preserves the existing timeline event, leaves the exact serialized localStorage envelope unchanged, adds no starter-pack events, and shows neutral cancellation feedback.
- Confirmation replaces student events with only the selected pack's supplemental events, persists schema version 2, and verifies that no persisted event ID belongs to the reserved default-event set.

This was a coverage-only amendment. Both tests passed on their first focused run, so no RED result was expected and no production code changed.

Focused verification:

```text
$ npm test -- src/App.test.tsx
Test Files  1 passed (1)
Tests       31 passed (31)
```

Final verification:

```text
$ npm test
Test Files  4 passed (4)
Tests       72 passed (72)

$ npm run build
vite build completed successfully (42 modules transformed)
```

Concerns: none.
