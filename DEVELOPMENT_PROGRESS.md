# Development progress

## Current phase

Phase 13 — Time Machine and Visualizer proper UI; Batch 46 polish and capture fixes.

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

## Next steps

- Review produced PNGs for visualizer and time machine content (visualizer and time-machine already captured with content).
- Decide on v2.0.2 after user review.
- No new release prepared; v2.0.2 remains the user's decision.