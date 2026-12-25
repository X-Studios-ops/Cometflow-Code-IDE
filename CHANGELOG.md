# Changelog

All notable changes to Cometflow IDE are listed here.

## 2.5.0 - 2026-12-25

- Real MCP client: stdio servers and HTTP servers (streamable HTTP / SSE) connect with the `initialize` handshake, list tools with `tools/list`, and call tools with `tools/call`. Every request has a 30-second timeout. The MCP panel shows each server's state (connecting, ready, error) and its tools, with a refresh and reconnect button.
- Permission gate enforced in the agent runtime: every MCP tool call, file write, and terminal command the agent asks for goes through allow / ask / deny. An ask shows an approve dialog with the server, tool, and arguments for MCP tools. A deny returns a clear message to the model. Settings has a default policy per category.
- Real split terminal panes: Split opens a second pane with its own shell, its own tabs, and its own output. Drag the divider to resize. Closing one pane keeps the other shell running until the panel closes.
- Agent terminal commands now run in the Windows command shell (cmd.exe) on Windows, so they no longer fail with `spawn sh ENOENT`.
- 722 tests in 116 files.

By Pratyush Ranjan Roul

## 2.4.1 - 2026-12-25

- Fixed slow startup on slower Windows laptops: the main window now shows after a short fallback timer and on page load, without waiting for the first paint. The old wait made the app look like it never opened, and the window appeared late.
- The app now logs page load failures and renderer crashes in the console, and still shows the window so the problem is visible.
- 701 tests in 115 files.

By Pratyush Ranjan Roul

## 2.4.0 - 2026-12-25

- Added spec mode: the Spec panel drafts, edits, and saves Markdown specs to `.cometflow/specs/`, and an approved spec is added to the agent context.
- Added MCP tool support: the MCP panel adds stdio and HTTP servers, lists their tools, and calls them through the permission gate, with clear handling for server failures and timeouts.
- Added custom agents: define name, description, system prompt, model, and allowed tools in `.cometflow/agents.json`, then pick the agent in the agent picker. Built-in agents are unchanged.
- Added inline edit: `Ctrl+K` in the editor opens an inline edit overlay, the model returns a diff, and you accept or reject it.
- Fixed a typecheck break in `extractImportSpecifiers` where a RegExp was iterated instead of its matches.
- Restored the MonacoEditor imports and the Spec panel empty state after the feature merge.
- 698 tests in 115 files.
- Version bump to 2.4.0. No dependency changes.

By Pratyush Ranjan Roul

## 2.3.0 - 2026-12-25

- Added a design system (tokens, Button, IconButton, TextInput, TextArea, Select, Checkbox, Switch, Card, PanelHeader, Tabs, Badge/StatusPill, EmptyState, Toolbar, Notice, Spinner) under src/renderer/src/ui/.
- Ported redesigned panels onto the design system: AI coding, Data tools, API client, Extensions, Remote tools, Testing, Chat, Agent, Deploy, Activity bar, Visualizer, Problems, Project memory, and Terminal.
- Added keyboard focus rings, hover and active states, and visible disabled states.
- Sidebar activity entries now use full names in their tooltips.
- Visualizer dependency graph now fits to the canvas and resizes with it.
- Added a command registry and command palette (Ctrl+Shift+P) with runnable editor, terminal, and view commands.
- LSP Problems panel now shows diagnostics and opens files at the reported line.
- Added project memory and rules support: reads and saves AGENTS.md and .cometflow/memory.md, and adds them to agent context.
- Added an agent permission gate with allow, ask, and deny rules for terminal and file actions.
- Added terminal tabs and split view.
- Added Vitest tests for the new components and behaviours.
- Added and regenerated screenshots for the redesigned panels.
- Version bump to 2.3.0. No dependency changes.

By Pratyush Ranjan Roul

## 2.2.1 - 2026-12-24

- Fixed the missing Windows app icon by replacing the corrupt build/icon.png and build/icon.ico files with valid icon files.
- The Windows window now uses build/icon.ico (shipped as an extra resource) for the taskbar and Alt-Tab.
- win.icon in electron-builder now points at build/icon.ico.
- Added unit tests that validate the PNG and every ICO frame.
- The Windows build workflow now fails early if the icon files are invalid and checks that the built EXE files contain icon resources.
- Version bump to 2.2.1. No dependency changes.

## 2.2.0 - 2026-12-24

- Added 10 verified Ollama local coding models to the curated catalogue (28 total).
- New "Best for your device" card in the Models panel with a ranked, unit-tested model advisor.
- The advisor scores RAM fit, GPU memory bonus, free disk with a 1 GB margin, and CPU cores as a tie-breaker.
- Handles unknown hardware values safely and shows an empty state when no model fits.
- Added unit tests for the scoring function and the card logic.
- Added the `best-model-card.png` screenshot and README documentation.
- Version bump to 2.2.0. No dependency changes.

## 2.0.3 - 2026-12-22

- Security and release hardening: symlink-safe security scan, lockfile-aware audit, lint and test gates in the Windows build.
- Markdown sanitization in preview and notebook rendering.
- AI stream and agent apply fixes.
- Hardened git token handling.
- Ollama, terminal, and LSP cleanup on stop, timeout, or window destroy.
- Windows test portability fixes.
- Extension reload cleanup with reload test.
- New tests for stream, debug adapter, and IPC terminal cleanup.
- Refreshed README screenshots with real fixture data.
- No dependency changes.

## 2.0.2 - 2026-12-21

- Repaired screenshot and glitch-pass capture scripts.
- Rebuilt the Time Machine and Visualizer panels.
- Workflow canvas with connected example steps.
- Visualizer zigzag layout with visible arrowheads.
- Blank-image guard in CI stops blank screenshots from being committed.
- README screenshots section refreshed.
- No dependency changes.

## 1.6.0 - 2026-12-21

- Bundled TypeScript language server and basedpyright for zero-setup language features.
- Prettier resolution from project then app.
- ESLint wired into Problems with lint on save and lint project action.

## 1.5.0 - 2026-12-21

- Main-process LSP manager over stdio for TypeScript/JavaScript and Python.
- Monaco providers for hover, completion, definition, references, symbols, and rename.
- LSP diagnostics in the Problems panel.
- Status bar LSP state and restart action.

## 1.4.0 - 2026-12-21

- Shared LSP helpers for frame parsing, URI mapping, diagnostics, symbols, and completion mapping.
- Shared formatter detection and missing-formatter messages.
- Shared ESLint result mapping with per-file caps.
- Format on save setting and Format Document command.

## 1.3.0 - 2026-12-21

- AI agent mode: one prompt proposes multi-file changes.
- Per-file diff review with approve/skip, approve all, and reject all.
- Safe apply with backups and undo last agent change.
- Context gathering with ignore rules and .env blocking.
- Strict JSON validation with retry on parse failure.

## 1.2.0 - 2026-12-21

- Inline AI autocomplete (ghost text) using a free local Ollama model.
- Tab accepts, Esc dismisses; typing keeps working.
- Settings for enable/disable, autocomplete model, and max suggestion length.
- Status bar toggle that persists, plus an "Autocomplete off" indicator with tooltip.
- Context caps and response cleanup for fast, quiet completions.

## 1.1.0 - 2026-12-21

- Bring Your Own Key (BYOK) cloud models for Google Gemini, OpenAI, Anthropic, and OpenRouter.
- Encrypted API key storage with per-provider verify, save, and remove.
- Cloud models in the model picker, plus custom model ids.
- Streaming chat support for cloud providers.

## 1.0.0 - 2026-12-20

- Stable release.
- First-run onboarding and a Help menu (welcome, open log file, check for updates).
- Error boundaries per panel, a readable error dialog with copy details, and a log file in the app data folder.
- Settings: application theme, editor tab size, terminal default shell, git author name and email, reset to defaults.
- Virtualized file tree and debounced search with cancel.
- Updated docs, MIT license, and release notes.

## 0.4.0 - 2026-12-20

- Ollama model catalogue and model manager.
- Installed model management, curated free model catalogue, one-click pull with progress and cancel.
- Hardware hint based on total system RAM.

## 0.3.0 - 2026-12-20

- Packages panel for Python (pip) and Node (npm).
- Integrated terminal with tabs and run actions.
- Apply AI code to files with diff preview.

## 0.2.0 - 2026-12-20

- Code mode with Monaco editor, file tree, tabs, quick open, find, and project search.
- GitHub Source Control and Sync panel.

## 0.1.0 - 2026-12-20

- Initial local-first chat workspace with Ollama model picker.
