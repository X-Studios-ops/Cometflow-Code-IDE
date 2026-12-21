# Cometflow Code IDE audit (Phase 0)

## Scope

This audit covers the repository at v1.9.0, commit `fd7e8cc1`. It lists what exists and works, what is incomplete, duplicated or risky, and a regression checklist for later batches.

## What exists and works

- Desktop shell: Electron main process, preload bridge, renderer app shell, activity bar, settings dialog.
- Workspace and files: open folder, file tree, read and write files, search and replace, previews, apply writes.
- Editor: Monaco-based editor, tabs, sessions, language detection, formatting, linting.
- Terminal: PTY-backed terminal with events.
- AI: Ollama local provider, cloud providers (Gemini, OpenAI, Anthropic, OpenRouter), API key storage with safeStorage, model catalogue, autocomplete, chat threads, agent mode with diff preview and undo.
- GitHub and git: device flow, status, snapshot, history, diff, stage, commit, push, pull, branches.
- LSP: start, stop, request, notify, diagnostics.
- Extensions: loader, enable and disable, reload, open folder.
- Deploy: Vercel and Cloudflare Pages with encrypted tokens, progress, live URL.
- Tests: 35 test files, mocked HTTP for providers and deploy.

## What is incomplete

- AI coding actions beyond chat and agent are not first-class commands: explain, fix, refactor, generate from comment, generate docs, suggest imports, explain diagnostic.
- Chat has no `@file`, `@folder`, `@selection`, or `@terminal` mentions, no file attachment picker, no context compression marker, no automatic relevant-file retrieval.
- No per-project model profiles in workspace settings.
- No model context-window awareness or prompt-size warning.
- No context compression summary marker.
- Model context sizes are not defined in code.

## Duplicated or overlapping parts

- AI provider logic exists in `src/main/ai-providers` and cloud model listing in `src/main/models`; both need one shared model-capability table.
- Agent mode and chat both stream text; a shared streaming helper would reduce duplication.
- Settings stores many flags; workspace settings are separate and need a merge rule.

## Security issues

- Secret storage uses `safeStorage` in `ApiKeyStore` and `DeployTokenStore`; this is good.
- `.env` and key files must stay out of chat context and agent paths; `isSafeAgentPath` and `isEnvFilePath` already block them.
- No paid API is used; all providers are BYOK or local.
- Need ensure context retrieval never reads `.gitignored` or secret files.

## Performance risks

- Renderer bundle is about 26 MB, mostly Monaco and language modes.
- AI context can grow without trimming; needs compression.
- File retrieval must stay local and limited to a few files.
- App must remain usable on a 4 GB RAM machine for non-AI work; AI calls must be optional and cancelable.

## Regression checklist

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` pass.
- Settings save and load works.
- Chat sends and streams with cancel.
- Agent preview and apply and undo works.
- Autocomplete works and can be disabled.
- Deploy tokens save, mask, verify, and deploy runs.
- No `.env` or key file is included in AI context.
- New AI coding commands show a diff before applying changes.