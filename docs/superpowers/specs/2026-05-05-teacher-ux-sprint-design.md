# Teacher UX Sprint Design

## Goal

Make the existing history timeline easier for a teacher to operate during class without changing the student-facing core workflow.

## Scope

This sprint keeps the app static and browser-only. It adds three teacher-facing improvements:

- A compact class summary strip that shows the current timeline range, total events, and student-added event count.
- A confirmation step before JSON import replaces existing student-added events.
- A starter JSON download action with a few sample student events teachers can reuse for demonstrations.

## Non-Goals

- No server storage, login, or collaboration.
- No editing or deleting individual events.
- No new curriculum unit selector.
- No visual redesign of the whole app.

## UX Details

The summary strip appears below the header and before the workspace grid. It should read like a quick operating dashboard, not a tutorial. The values are derived from the active combined event list and the selected event.

The import confirmation appears only when the class already has student-added events and the imported JSON is valid. Cancelling keeps the current events unchanged.

The starter JSON action lives with the existing JSON controls in the toolbar. It downloads a valid import payload containing student-style events within the allowed year range.

## Data Flow

- `src/data/sampleClassEvents.ts` owns starter events.
- `src/lib/lessonPack.ts` builds the starter export payload using the existing `buildExportPayload` format.
- `src/components/ClassSummary.tsx` displays derived classroom metrics.
- `src/App.tsx` wires the summary, guarded import, and starter download action.

## Testing

Add tests for:

- Starter payload shape and sorted event years.
- Summary strip rendering and student-added count updates.
- Import cancellation preserving existing events.
- Starter JSON button creating a download and status message.
