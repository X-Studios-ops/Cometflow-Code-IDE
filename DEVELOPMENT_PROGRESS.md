# Development progress

## Current phase

Phase 14 — v2.0.3 released; Batches 50 to 53 shipped.

## Completed tasks

- Phase 0 audit written to `docs/audit.md`.
- v1.9.0 released with deploy features.
- Phase 1 complete.
- Phase 2 complete.
- Phase 3 complete.
- Phase 4 complete.
- Phase 5 pure debug and test runner helpers added.
- Added docs/debugging.md and docs/testing.md.
- Phase 8 provider ecosystem complete.
- Phase 9 project tools complete.
- Phase 10 security, performance and customization complete.
- Phase 11 Time Machine and Visualizer complete.
- Phase 12 light default theme and UI docs complete.
- Phase 13 final audit and release v2.0.0.
- Batch 40 workflow builder and multi-agent helpers.
- Batch 41 shared helpers for workflow graph, markdown, notebook, multi-agent.
- Batch 42 wired previews, canvas, multi-agent, remote tools.
- Batch 43 real multi-agent path, lazy Mermaid, v2.0.1.
- Batch 44 visualizer and time machine capture fixes.
- Batch 45 proper Time Machine and Visualizer UI, checkpoint read support.
- Batch 46 screenshot script fixes, workflow canvas fix, Time Machine and Visualizer CSS styling.
- Batch 47 finished-panel polish for Visualizer and Workflow canvas; capture verification.
- Batch 48 security and honesty cleanup: npm audit review, shot-check guard, README screenshots refresh.
- Batch 49 v2.0.2 patch release: version bump, release notes, Windows build and release published. Tag `v2.0.2` on `d1788ba`; Build Windows run `50908255643` passed; assets Setup 2.0.2 (158,095,833 bytes), Portable 2.0.2 (136,257,501 bytes) and SHA256SUMS.txt.
- Batch 53 polish: extension reload cleanup, three test gaps closed, README screenshots made realistic.
- Batch 54 v2.0.3 release: version bump, release notes, Windows build and release published.

## Pending tasks

- Review produced PNGs for visualizer and time machine content.
- Notebook viewer remains read-only.
- Remote tools view remains basic.
- Audit follow-up: 12 dependency advisories stay documented in docs/security.md; deeper review remains for AI streaming, agent mode, GitHub sync and memory leaks.

## Changed files (Batch 46)

- `scripts/screenshots.mjs`: capture mock already-open folder handling, time-machine landmark, markdown preview and notebook exact matches.
- `scripts/mock-bridge.js`: added `timeMachine.read` mock.
- `src/renderer/src/workflow/WorkflowPanel.tsx`: header, canvas boxes and lines, empty state with Add step, no page scroll.
- `src/renderer/src/workflow/workflow.css`: new styles.
- `src/renderer/src/time-machine/TimeMachinePanel.tsx`: panel header, card rows, monospace diff with add/remove colours.
- `src/renderer/src/time-machine/time-machine.css`: new styles.
- `src/renderer/src/visualizer/VisualizerPanel.tsx`: panel header, controls, legend, node labels.
- `src/renderer/src/visualizer/visualizer.css`: new styles.
- `DEVELOPMENT_PROGRESS.md`.

## Test results

- `npm run lint`, `npm run typecheck`, `npm test` (454 passed, 57 files), `npm run build` passed.
- Screenshots workflow run `50891067023` (main, commit `ce5c7059`): success.
- Glitch-pass workflow run `50891066187` (main, commit `ce5c7059`): success.
- `workflow-canvas.png` shows a real canvas with a `step-1` box and connection handle.

## Known issues

- Local screenshot execution blocked by missing Chromium system library `libglib-2.0.so.0`; CI runs screenshots.
- npm audit reports 12 vulnerabilities (6 moderate, 6 high) in transitive dependencies; none fixable safely within current major versions (see docs/security.md).

## Changed files (Batch 47)

- `src/renderer/src/visualizer/VisualizerPanel.tsx`: flex column panel, scrollable SVG area, rounded-rect nodes sized to labels with truncated labels and `<title>`, deterministic 4-column grid (220/120 spacing), arrowhead import edges behind nodes at 0.9 opacity, fit-to-bounds viewBox, zoom/pan retained.
- `src/renderer/src/visualizer/visualizer.css`: canvas `overflow: auto`.
- `src/renderer/src/workflow/WorkflowPanel.tsx`: prebuilt 3-step example workflow (Run task: Build, Test run: npm test, Git commit: Batch 47) connected in order; grid placement for new steps; labeled boxes; 24x24 delete control; arrowhead edges; scrollable canvas with dynamic size; Clear button; high-contrast styling.
- `src/renderer/src/workflow/workflow.css`: canvas `overflow: auto`, SVG auto size.
- `scripts/screenshots.mjs`: workflow landmark waits for `.panel svg text`.
- `DEVELOPMENT_PROGRESS.md`.

## Test results

- `npm run lint`, `npm run typecheck`, `npm test` (454 passed, 57 files), `npm run build` passed.
- `node --check scripts/mock-bridge.js scripts/screenshots.mjs scripts/glitch-pass.mjs` passed.
- Screenshots workflow run `50899068448` (main, code commit `f346183718dad4e16a451aff56dfecdb0af171ae`, screenshot commit `188c2645261022bdef34d5d97bfe9c63c65b46ee`): success.
- Glitch Pass workflow run `50899067592` (main, commit `f346183718dad4e16a451aff56dfecdb0af171ae`): success.
- `docs/screenshots/visualizer.png` and `docs/screenshots/workflow-canvas.png` regenerated by CI (workflow-canvas.png no longer the 45-byte corrupted file); both workflows succeeded, confirming non-blank captures.

## Changed files (Batch 47 follow-up)

- `src/renderer/src/workflow/WorkflowPanel.tsx`: loads persisted workflow on mount only when it contains steps, so the seeded 3-step example (Run task: Build, Test run: npm test, Git commit: Batch 47) stays initial state; step groups carry `.wf-node`, edges are `.wf-edge` paths.
- `scripts/mock-bridge.js`: `readFile` special-cases `.cometflow/workflows/canvas.json` and returns the seeded 3-step workflow JSON.
- `src/renderer/src/visualizer/VisualizerPanel.tsx`: zigzag layout (x = 60 + index*220, y = 60 + (index % 2)*120), arrow marker 8px, stroke 2.5, stronger accent tint #334155; edges end at node edges so arrowheads show; fit-to-bounds viewBox with 24px padding.
- `scripts/screenshots.mjs`: visualizer and workflow captures shoot the `.panel` element from its own top; workflow shot asserts 3 `.wf-node` boxes and >=2 `.wf-edge` paths before shooting, throwing clearly otherwise.
- `DEVELOPMENT_PROGRESS.md`.

## Test results (Batch 47 follow-up)

- `npm run lint`, `npm run typecheck`, `npm test` (454 passed, 57 files), `npm run build` passed.
- `node --check scripts/mock-bridge.js scripts/screenshots.mjs scripts/glitch-pass.mjs` passed.
- Screenshots workflow run `50902671702` (main, commit `28e106424f952d1fb10414cca405eac8216aeef6`): success.
- Glitch Pass workflow run `50902671515` (main, commit `28e106424f952d1fb10414cca405eac8216aeef6`): success.
- Local PNG check: workflow-canvas.png 1708x1800, 1,420,367 non-blank pixels (46.2%); visualizer.png 1290x1800, 537,146 non-blank pixels (23.1%).
- `workflow-canvas.png` now shows the heading "Workflow canvas" and three step boxes (Run task: Build, Test run: npm test, Git commit: Batch 47) connected by right-pointing arrows.
- `visualizer.png` now shows the "Visualizer" heading and four nodes (index.ts, app.ts, utils.ts, view.tsx) on a zigzag with visible directed arrowheads.

## Changed files (Batch 48)

- `scripts/shot-check.mjs`: new guard that reads every PNG in docs/screenshots and fails when a file is under 20 KB or has fewer than 5% non-white pixels (pure Node, PNG header + zlib inflate).
- `.github/workflows/screenshots.yml`: added `node scripts/shot-check.mjs` step after capture and before commit.
- `package.json`: added `shot-check` script.
- `README.md`: screenshots section now lists all 13 files in docs/screenshots with one-line captions; limitations list refreshed.
- `docs/security.md`: dependency audit before/after counts and unfixable advisory list.
- `DEVELOPMENT_PROGRESS.md`: this update.

## Test results (Batch 48)

- `npm run lint`, `npm run typecheck`, `npm test` (454 passed, 57 files), `npm run build` passed.
- `node --check scripts/mock-bridge.js scripts/screenshots.mjs scripts/glitch-pass.mjs scripts/shot-check.mjs` passed.
- shot-check on current docs/screenshots: all 11 local PNGs passed (agent-panel, command-palette, editor-problems, security, settings-models, source-control, time-machine, tools, visualizer, welcome-empty, workflow-canvas); remote has 13 including markdown-preview and notebook-viewer.
- Audit: before 12 (6 moderate, 6 high); after 12 (6 moderate, 6 high).

## Next steps

- Review produced PNGs for visualizer and workflow-canvas content.
- Batch 50 security and release hardening in progress.

## Changed files (Batch 49)

- `package.json`, `package-lock.json`, `scripts/mock-bridge.js`: version 2.0.2.
- `docs/releases/v2.0.2.md`: release notes for v2.0.2.

## Test results (Batch 49)

- Build Windows run `50908255643` passed.
- GitHub Release v2.0.2 published: Cometflow-IDE-Setup-2.0.2.exe (158,095,833 bytes), Cometflow-IDE-Portable-2.0.2.exe (136,257,501 bytes), SHA256SUMS.txt.
- Tag `v2.0.2` points to commit `d1788ba` (release notes commit).

## Changed files (Batch 56)

- `src/renderer/src/workspace/onboarding-progress.ts`: `stepAction`/`OnboardingAction` mapping; tests.
- `src/renderer/src/workspace/EmptyState.tsx`: clickable steps + progress bar.
- `src/renderer/src/app-shell/App.tsx`: wires `onStepAction`.
- `src/renderer/src/app-shell/app.css`: type scale `--text-2xs`..`--text-4xl`, spacing scale `--space-1`..`--space-9`, responsive narrow-width rules, toast selector fix.
- `src/renderer/src/ui/a11y.ts` + tests (4).
- `src/renderer/src/ui/LoadingState.tsx` + css + tests (2).
- `scripts/screenshots.mjs`: added `narrow-layout.png` at 900 px.
- `README.md`: Narrow layout caption.

## Test results (Batch 56)

- `npm test`: 521 passed / 70 files; typecheck + lint pass.
- Build Windows 51162873828 success; Screenshots 51162889606 success; Glitch Pass 51162903831 success.
- Remote head after restore commits: `3d170ef6d6c35f636a784782522f4729677d1f16`.

## Changed files (Batch 57)

- Token application across panels (sizes only): `src/renderer/src/**/*.css` (675 replacements).
- Sidebar collapse to icons under 900 px: `src/renderer/src/app-shell/app.css`, `Sidebar.tsx`.
- `docs/DEVELOPMENT_PROGRESS.md`: Batch 56 + Batch 57 entries.
- `package.json`: version bump to 2.1.0.
- `docs/releases/v2.1.0.md`: release notes.
- Audit: typecheck, lint, tests, build pass; npm audit 12 advisories unchanged; Electron security config verified.

## Test results (Batch 57)

- `npm test`: 521 passed / 70 files; typecheck + lint + build pass.
- npm audit: 12 (6 moderate, 6 high), unchanged (documented in docs/security.md).
- Cold/warm startup and idle RAM: not measured in this environment (no display/GPU; Electron window cannot open headless here). Renderer bundle 26.7 MB.
