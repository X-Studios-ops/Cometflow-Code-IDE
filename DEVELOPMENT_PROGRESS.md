# Development progress

## Current phase

Phase 13 — Time Machine and Visualizer proper UI; Batch 47 finished-panel polish and capture verification.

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

## Pending tasks

- Review produced PNGs for visualizer and time machine content.
- Decide whether to prepare v2.0.2.
- Markdown preview sanitization remains basic.
- Notebook viewer remains read-only.
- Remote tools view remains basic.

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
- npm audit reports 15 vulnerabilities (13 moderate, 2 high) in transitive dependencies.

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
- Screenshots and Glitch Pass workflows dispatched on `main` after push; run ids and conclusions recorded below.

## Next steps

- Review produced PNGs for visualizer and workflow-canvas content.
- Decide on v2.0.2 after user review.
- No new release prepared; v2.0.2 remains the user's decision.
