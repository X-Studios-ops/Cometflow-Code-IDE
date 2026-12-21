# Development progress

## Current phase

Phase 1 — AI coding intelligence (partial: backend, helpers, basic UI).

## Completed tasks

- Phase 0 audit written to `docs/audit.md`.
- v1.9.0 released with deploy features.
- Added shared AI coding helpers and tests.
- Added AI coding IPC handlers and preload bridge.
- Added AI coding panel and activity-bar entry.
- Added chat context mentions, auto context, compression, model fit check.
- Added `aiAutoContext` setting.

## Pending tasks

- Per-project model profiles.
- Diff preview and apply flow in AI coding panel.
- Chat @folder, @selection, @terminal mentions.
- Show compression marker to user.
- Settings UI for `aiAutoContext`.
- More AI coding tests.

## Changed files

- `docs/audit.md`
- `DEVELOPMENT_PROGRESS.md`

## Test results

- `npm run lint`, `npm run typecheck`, `npm test` (385 passed), `npm run build` passed.

## Known issues

- AI coding commands are not implemented yet.
- Chat mentions and context retrieval are not implemented yet.

## Next steps

- Implement per-project model profiles in workspace settings.
- Add diff preview and apply in AI coding panel.
- Add remaining chat mentions and UI toggles.