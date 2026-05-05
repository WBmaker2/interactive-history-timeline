# Toolchain Stabilization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the interactive history timeline project build and test reproducibly again by replacing `latest` dependencies with stable pinned versions that avoid the current `rolldown` native binding failure.

**Architecture:** Keep the app runtime unchanged. Stabilize only the package metadata, npm lockfile, and local Node version hints so the existing Vite + React + Vitest project can be installed, tested, built, and deployed consistently.

**Tech Stack:** Vite 7, React 19, TypeScript 5, Vitest 3, React Testing Library, jsdom, npm lockfile v3, GitHub Pages workflow on Node 22.

---

## Current Failure

Running `npm test` or `npm run build` with the current `latest` dependencies resolves to Vite 8 and Vitest 4. Vite 8 pulls `rolldown@1.0.0-rc.16`; on this macOS environment, loading `@rolldown/binding-darwin-arm64` fails with a code-signing/native binding error.

Root cause: the project depends on moving `latest` tags for build and test tooling, so a later install can silently move the project to an incompatible toolchain.

Execution note: after pinning away from Vite 8, the Codex desktop shell still resolved `node` to `/Applications/Codex.app/Contents/Resources/node`, which hit the same macOS native-addon signing failure with Rollup. Verification passes when npm scripts run with the project Node path first in `PATH`; `.nvmrc` records the intended Node major for normal developer shells and CI uses Node 22.

## File Structure

- Modify: `package.json`
  - Remove all `latest` dependency ranges.
  - Keep only React runtime packages in `dependencies`.
  - Move build/test tooling to `devDependencies`.
  - Add a Node engine hint that matches Vite 7 and the GitHub Pages workflow.
- Create: `.nvmrc`
  - Pin local developer shells to Node 22, matching CI.
- Modify: `package-lock.json`
  - Regenerate from npm after `package.json` is updated.
- No app source files should change in this stabilization pass.

## Task 1: Pin Package Metadata

**Files:**
- Modify: `package.json`
- Create: `.nvmrc`

- [x] **Step 1: Replace `latest` dependency ranges**

Update `package.json` to use these concrete versions:

```json
{
  "dependencies": {
    "react": "19.2.5",
    "react-dom": "19.2.5"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "6.9.1",
    "@testing-library/react": "16.3.2",
    "@testing-library/user-event": "14.6.1",
    "@types/react": "19.2.14",
    "@types/react-dom": "19.2.3",
    "@vitejs/plugin-react": "5.2.0",
    "jsdom": "29.1.1",
    "typescript": "5.9.3",
    "vite": "7.3.2",
    "vitest": "3.2.4"
  }
}
```

Add:

```json
"engines": {
  "node": ">=22.12.0"
}
```

- [x] **Step 2: Add Node version hint**

Create `.nvmrc`:

```text
22
```

- [x] **Step 3: Check package JSON syntax**

Run:

```bash
node --check package.json
```

Expected: JSON parsing is not supported by `node --check`; instead use `npm pkg get name`.

Run:

```bash
npm pkg get name
```

Expected: `"interactive-history-timeline"`

## Task 2: Regenerate Dependencies

**Files:**
- Modify: `package-lock.json`
- Update local: `node_modules/`

- [x] **Step 1: Reinstall from updated manifest**

Run:

```bash
npm install
```

Expected:
- `package-lock.json` updates.
- `node_modules/vite/package.json` resolves to `7.3.2`.
- `node_modules/vitest/package.json` resolves to `3.2.4`.
- `package-lock.json` no longer includes top-level `rolldown` packages from Vite 8.

- [x] **Step 2: Verify resolved versions**

Run:

```bash
node -p "require('./node_modules/vite/package.json').version"
node -p "require('./node_modules/vitest/package.json').version"
node -p "require('./node_modules/typescript/package.json').version"
```

Expected:
- `7.3.2`
- `3.2.4`
- `5.9.3`

## Task 3: Restore Verification Commands

**Files:**
- No source changes expected.

- [x] **Step 1: Run unit and integration tests**

Run:

```bash
npm test
```

Expected: all Vitest test files pass.

- [x] **Step 2: Run production build**

Run:

```bash
npm run build
```

Expected: TypeScript build and Vite production build pass.

- [x] **Step 3: Inspect diff**

Run:

```bash
git diff -- package.json package-lock.json .nvmrc
```

Expected: diff only contains toolchain stabilization changes.

## Task 4: Commit-Ready Review

**Files:**
- Review: `package.json`
- Review: `package-lock.json`
- Review: `.nvmrc`

- [x] **Step 1: Confirm no app behavior changed**

Run:

```bash
git diff -- src
```

Expected: no diff.

- [x] **Step 2: Confirm git status**

Run:

```bash
git status --short
```

Expected: only `package.json`, `package-lock.json`, `.nvmrc`, and this plan document are changed.

- [x] **Step 3: Suggested commit**

```bash
git add package.json package-lock.json .nvmrc docs/superpowers/plans/2026-05-05-toolchain-stabilization.md
git commit -m "chore: stabilize frontend toolchain"
```
