# Cometflow IDE

An open-source, local-first AI development workspace for Windows. Cometflow IDE is a project by [X Studios Ops](https://github.com/X-Studios-ops).

Cometflow runs as a desktop app and uses local models on your own machine through [Ollama](https://ollama.com) by default. There are no Cometflow accounts and no telemetry. Cloud models are optional and use your own API key. GitHub sign-in is optional and only used when you connect a repository. Switch models at any time without losing the conversation.

## What works in this milestone

- A light desktop shell with a Windows title bar, activity bar, sidebar, and conversation view.
- Ollama detection: shows whether the local server is reachable and lists installed models in a model picker.
- Model selection saved across restarts. The conversation is kept when you switch models.
- Streaming chat with any selected local model, with Markdown, code blocks, copy buttons, and a stop button.
- Local chat history saved on the device. Delete a chat or start a new one from the sidebar.
- Settings dialog for the Ollama address, system prompt, temperature, Enter-to-send, and editor options. Settings are saved locally.
- Code mode with a real Monaco editor, a real folder tree opened from disk, tabs, quick open, find, a command palette, word wrap, font size, and a problems panel.
- A GitHub Source Control & Sync panel: GitHub device-flow sign-in, repository detection, clone and init, changes with diffs and staging, commits, push, pull, sync, branches, and history.
- An integrated terminal: a real shell in the open folder with tabs, run actions for common project commands, clear, kill, scrollback, and a resizable split pane with a second independent shell.
- A Packages panel for Python (pip) and Node (`package.json` / npm) packages with search, install, upgrade, and uninstall.
- A Models panel: detects Ollama, lists installed models, and offers a curated free catalogue with one-click pull, delete, and a hardware hint.
- Project-wide search and replace (`Ctrl+Shift+F`) with include/exclude globs, case and regex toggles, and a count preview before replacing.
- Apply AI code to a file: an **Apply to file** button on fenced code blocks that name a file, with a diff preview and a confirm step before anything is written.
- Agent mode: propose multi-file changes from one prompt, review per-file diffs, approve or skip each file, apply safely with backups, and undo the last agent change.
- Spec mode: draft a Markdown spec (goal, requirements, files, steps) before code is written; stream it from the configured model, stop and retry, then save it to `docs/specs/` after one confirm, and include it in agent context.
- MCP tools: a real MCP client for stdio and HTTP (streamable HTTP / SSE) servers. It connects, shows each server's state and tools, reconnects on demand, calls tools through the agent permission gate, uses a 30-second request timeout, and stops stdio child processes when the app quits.
- Custom agents: define name, prompt, model, and tools in `.cometflow/agents.json`. The agent panel lists built-in agents with a one-line description and model pick above the custom agents; delete is offered only for custom agents.
- Inline edit: select code and press Ctrl+K to ask the AI for a change; the result shows as an inline diff on the selected lines with Accept and Reject. Reject leaves the buffer unchanged; Accept replaces the selection and marks the file dirty, and the file is written only when saved. One request at a time.
- Deploy: one-click publish of a folder to Vercel or Cloudflare Pages with your own token, real progress states, and the live URL. Nothing deploys until you press Deploy.
- Format on save: run Prettier for web files or black/yapf for Python, with a setting to turn it on or off.
- Language servers: hover, completion, go to definition, find references, document symbols, rename, and diagnostics for TypeScript, JavaScript, and Python. The bundled stdio servers are `typescript-language-server` and `basedpyright`, so no separate install is needed.
- Linting: ESLint runs on save and on demand, with results in the Problems panel.

GitHub sign-in works out of the box: the app ships with Cometflow's public GitHub OAuth client ID, so you do not need to create an OAuth app.

## Cloud models (bring your own key)

Cometflow can use cloud models beside local Ollama models. Open **Settings → API keys** and paste a key for Google Gemini, OpenAI, Anthropic, or OpenRouter. Keys stay on this device in encrypted storage; no key is bundled with the app, and Ollama remains the default when no key is set.

- Each provider has a **Verify** button that makes one real request to the provider and marks the key as Valid or Invalid.
- When a key is saved, that provider's models appear in the model picker, labelled with the provider.
- You can also type a model id that is not in the list.
- If a key stops working during a chat, Cometflow shows a clear message and you can switch back to an Ollama model.

Local models run only through Ollama; other local runtimes are not supported yet. Cloud models need a network connection and a saved key. Model downloads inside the app work for Ollama models in the Models panel.

### Limitations

- External tools are required for some features: Ollama for local models, Docker for container tasks, and SSH for remote work.
- Mermaid diagrams are loaded lazily.
- Notebook execution needs a Python kernel.
- Multi-agent transport works only against a configured provider.
- Some npm audit advisories could not be fixed safely without a major version bump or downgrade; see [docs/security.md](docs/security.md).

## Social preview

![Cometflow IDE social preview](docs/brand/social-preview.jpg)

By Pratyush Ranjan Roul

## Screenshots

These images are captured from the real app components and styles with sample data, rendered headlessly because the Electron window cannot open on a display in this environment.

![Agent panel](docs/screenshots/agent-panel.png)
Agent panel proposing multi-file changes.

![Spec mode](docs/screenshots/spec-panel.png)
Spec mode with a drafted spec: a goal line and numbered steps.

![MCP tools](docs/screenshots/mcp-tools.png)
MCP tools panel with a configured server and its tool list.

![Custom agents](docs/screenshots/custom-agents.png)
Custom agents panel with a custom agent defined in `.cometflow/agents.json`.

![Inline edit](docs/screenshots/inline-edit.png)
Inline edit open from Ctrl+K with a prompt field and a proposed change.

![Split terminal](docs/screenshots/terminal-split.png)
Split terminal with two panes running different commands.

![Command palette](docs/screenshots/command-palette.png)
Command palette over the editor.

![Editor with diagnostics in the Problems panel](docs/screenshots/editor-problems.png)
Editor with diagnostics in the Problems panel.

![Markdown preview](docs/screenshots/markdown-preview.png)
Markdown preview with headings, list, table, and code block.

![Notebook viewer](docs/screenshots/notebook-viewer.png)
Notebook viewer with two cells and one output.

![Security view](docs/screenshots/security.png)
Security view scanning the workspace.

![Models panel](docs/screenshots/settings-models.png)
Models panel with installed models, selected model, and hardware badges.

![Best model card](docs/screenshots/best-model-card.png)
The "Best for your device" card with a one-line reason and a use button.

![Source control panel](docs/screenshots/source-control.png)
Source control panel with changes and branches.

![Time machine](docs/screenshots/time-machine.png)
Time machine checkpoint list and diff.

![Tools panel](docs/screenshots/tools.png)
Tools panel with detected versions and install hints.

![Visualizer](docs/screenshots/visualizer.png)
Visualizer showing a dependency graph.

![Empty states](docs/screenshots/empty-states.png)
Empty states for the explorer with no folder open and chat with no provider.

![Onboarding checklist](docs/screenshots/onboarding-checklist.png)
First-run onboarding checklist on the welcome screen.

![Welcome and empty state (light theme)](docs/screenshots/welcome-empty.png)
Welcome and empty state in the light theme.

![Workflow canvas](docs/screenshots/workflow-canvas.png)
Workflow canvas with connected steps.

![Narrow layout](docs/screenshots/narrow-layout.png)
Narrow layout at 900 px width: sidebar hidden behind a toggle, chat input stacked.

![Preview panel (desktop)](docs/screenshots/preview-desktop.png)
Preview panel running a local page in the desktop viewport.

![Preview panel (mobile)](docs/screenshots/preview-mobile.png)
Preview panel with the viewport set to mobile.

![Preview panel (tablet)](docs/screenshots/preview-tablet.png)
Preview panel with the viewport set to tablet.

![Preview console](docs/screenshots/preview-console.png)
Preview console drawer open with log lines and an error count.

![Markdown preview in the Preview panel](docs/screenshots/preview-markdown.png)
Markdown preview rendered in the Preview panel without a dev server.

![AI coding panel](docs/screenshots/ai-coding.png)
AI coding panel with task and model pickers, prompt area, and result.

![Data tools](docs/screenshots/data-tools.png)
Data tools with JSON/YAML validation and SQLite query results.

![API client](docs/screenshots/api-client.png)
API client with HTTP request, collections, profiles, and history.

![Extensions](docs/screenshots/extensions.png)
Extensions list with enable/disable switches.

![Remote tools](docs/screenshots/remote-tools.png)
Remote tools with saved hosts and connection status.

![Testing](docs/screenshots/testing.png)
Testing panel with run all and results.

![Multi-agent](docs/screenshots/multi-agent.png)
Multi-agent panel with a task box and a role timeline.

![Codebase intelligence](docs/screenshots/codebase.png)
Codebase intelligence panel with architecture, search, health, and Q&A.

![Debug](docs/screenshots/debug.png)
Debug panel with start, pause, continue, and stop controls.

## Code editor

Switch to **Code** from the activity bar. Chat keeps running in the background; open tabs and the folder stay as you left them.

- **Monaco editor** with TypeScript, JavaScript, HTML, CSS, JSON, Markdown, Python, and shell syntax highlighting, line numbers, a minimap, light and dark editor themes, and a status bar (line, column, language, file size).
- **Open Folder** uses the native folder picker. The explorer shows the real tree with expand/collapse, icons by file type, a filter box, and refresh. You can create files and folders, rename, and delete (with a confirm first).
- **Guards instead of broken tabs.** Files over 1.5 MB, binary files, and files that are not UTF-8 text are not opened; the editor shows a clear message instead.
- **Tabs** with a dirty dot per file, a close button that asks before dropping unsaved changes, and a saved session that reopens the last folder and tabs on start.
- **Quick open** (`Ctrl+P`) jumps to a file by name; **find** (`Ctrl+F`) searches inside the current file; **search in folder** (`Ctrl+Shift+F`) opens project-wide search and replace; the **command palette** (`Ctrl+Shift+P`) runs the editor actions, including the terminal commands.
- **Status bar** toggles for Problems, Search, and Terminal, next to the theme, word wrap, minimap, and language controls.
- **Problems panel** shows real diagnostics from Monaco's own language services for open TypeScript, JavaScript, JSON, CSS, and HTML files. It never invents errors, and it says so when a file type is not checked.
- **Settings → Editor** controls the editor theme, word wrap, minimap, font size (10 to 28), and whether `node_modules`, `.git`, `dist`, and `build` appear in the explorer and quick open (hidden by default).

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+P` | Quick open a file by name |
| `Ctrl+Shift+P` | Command palette |
| `Ctrl+F` | Find in the current file |
| `Ctrl+Shift+F` | Search and replace across the open folder |
| `Ctrl+\`` | Show or hide the terminal |
| `Ctrl+S` | Save the current file |
| `Ctrl+Shift+S` | Save all unsaved files |
| `Ctrl+W` | Close the current tab (asks before dropping unsaved changes) |

On macOS, use `Cmd` instead of `Ctrl`.

### Limits

- The editor reads and writes plain UTF-8 text files inside the open folder only. Every path from the open folder is checked in the main process, including symlinks, so nothing outside the folder can be read or written.
- One file can be up to 1.5 MB to open and 4 MB of text to save. Quick open scans up to 20,000 files, and up to 50 tabs stay open at once.
- Editor settings and the last session are saved in separate local files. Nothing is uploaded.

## Integrated terminal

Open the terminal with the **Terminal** button in the status bar, the command palette (**Toggle Terminal**), or `Ctrl+\``. It runs a real shell in the open folder and starts in that folder as its working directory.

- **Shells:** PowerShell on Windows, and `$SHELL` (or `bash`/`zsh`) on macOS and Linux. If the shell cannot start, the panel says so with the real error and a link to the shell's download page instead of showing a dead prompt.
- **Tabs:** create as many terminal instances as you need, switch between them, clear the scrollback with **Clear**, and stop the running shell with **Kill**; the tab then shows the exit message.
- **Split terminal:** click **Split** to open a second pane with its own shell, its own tabs, its own output, and its own input. Drag the divider between the panes to resize them. Closing one tab or one pane stops only that shell; the other pane keeps running. Both shells stay open until the panel or the folder closes.
- **Run actions:** the toolbar offers one-click commands detected from the open folder: `npm run dev` (when `package.json` has a `dev` script), `npm start` (when `package.json` has a `start` script), `npm test` (when `package.json` has a `test` script), and `python main.py` (when `main.py` exists).
- **Input and output:** the panel is a scrollback view with a line-based input row. Type a command, press Enter, and its output streams into the scrollback. The terminal is not a full TTY emulator; interactive full-screen programs are not supported.
- Terminals are tied to the open folder's working directory and close when the folder closes or changes. You can resize the panel by dragging its top edge, and the scrollback reflows to the new size.

See [split terminal](docs/screenshots/terminal-split.png) for two panes with different command output.

## MCP tools and agent permissions

In **Agent → MCP**, add a stdio server (command and arguments) or an HTTP server (URL). The config is saved in `.cometflow/mcp.json`. On connect, Cometflow runs the MCP `initialize` handshake, then lists tools with `tools/list`. Each server shows its state: **Connecting…**, **Ready**, or **Error** with the real message. Tools appear under the server with their names and descriptions. **Refresh / Reconnect** restarts every server and lists tools again.

- **Transports:** stdio servers start as a child process and use newline-delimited JSON-RPC on stdin/stdout. HTTP servers use streamable HTTP POST requests and accept JSON or SSE event-stream replies. A session id from the server is sent on later requests.
- **Errors and timeouts:** every request has a 30-second timeout. Bad JSON, an HTTP error, a JSON-RPC error, a server crash, or a command that cannot start shows a clear message in the panel instead of failing silently.
- **Cleanup:** stdio child processes are stopped when the app quits or when their server is removed.
- **Permission gate:** every MCP tool call and every file edit or terminal command the agent asks for goes through the policy set in **Settings → Agent → Permission policy per category**. **Allow** runs the action. **Ask** shows a confirm dialog with the action details; for MCP tools the dialog shows the server, the tool, and the arguments. **Deny** refuses the action and sends a clear "Permission denied" message back to the model. The default is Allow for nothing, Ask for file edits, terminal commands, dependency installs, deploys, destructive commands, and MCP tools, and Deny for network requests.

See [MCP tools](docs/screenshots/mcp-tools.png) for a configured server and its tool list.

## Agent tool calling

In Agent mode, a model that supports tools can call tools during a run. Cometflow sends the tool list to OpenAI-compatible and OpenRouter models, Anthropic, Ollama, and Gemini. Streamed tool calls are rebuilt from their fragments, then run one at a time. Each call passes the permission gate from Settings → Agent. When the policy is Ask, an approve dialog appears and shows the server, the tool, and the arguments. Read them, then choose Allow to run the tool or Deny to refuse it. Allow runs the tool and sends the result back to the model so the run continues. Deny sends a short denial back to the model and the run continues. Runs stop after 8 tool calls. Models that do not support tools fall back to the old text plan flow after one retry.

See [agent tool call](docs/screenshots/agent-tool-call.png) for a call and its approved result.

Full details: [release notes for 2.6.0](docs/releases/v2.6.0.md).

## Packages

Open **Packages** (the box icon) in the activity bar. It lists packages without needing a terminal:

- **Python packages** from `pip list --format=json` and **Node packages** from the `dependencies` and `devDependencies` in the open folder's `package.json`.
- **Install** with `pip install <name>` or `npm install <name>`, **Upgrade** (`pip install --upgrade <name>` / `npm install <name>@latest`), and **Uninstall** (`pip uninstall -y <name>` / `npm uninstall <name>`).
- **Live progress and real output:** the job card streams the command's real stdout and stderr and then shows the real exit result. Successful and failed commands are reported exactly as they happened.
- **Honest missing-tool messages:** when Python, pip, Node.js, or npm is not found, the panel says which one is missing, how to install it, and links to the download page. It never pretends a list is empty when the tool is absent.
- **Search and filter:** filter the installed lists by name, or narrow to Python or Node.

## Models

Open **Models** (the chip icon) in the activity bar. Ollama is not bundled; Cometflow detects it and helps you install models locally.

- **Detection:** shows whether Ollama is running, whether the `ollama` command is on PATH, the server version, and the server address. When it is missing or offline, the panel shows the download link (https://ollama.com/download) and a **Retry** button.
- **Installed models:** name, size, parameter size, family, and modified time. Actions: **Use** (makes it the chat model, keeping chat context on switch), **Details**, and **Delete** (with confirm).
- **Curated catalogue:** 28 free coding models grouped by RAM need (Light 4-8 GB, Medium 8-16 GB, Heavy 16 GB+). Filter by All, Coding, Underrated, or Installed, and search by name. A few picks are marked **Underrated**.
- **Best for your device:** a card at the top of the Models panel reads your RAM, GPU memory, free disk, and CPU cores, then picks the best catalogue model that fits. It shows the model label, download size, RAM tier, a one-line plain-English reason, and a **Use this model** button. The button selects an installed model, or pulls it with the normal install flow. If no model fits, the card shows a short empty-state message.
- **One-click pull:** streams real progress (status, bytes, percent), supports cancel, and reports disk-full or network errors honestly. A free-text field lets you pull any tag not in the catalogue.
- **Hardware hint:** shows total system RAM and which tier fits.
- Pulling runs in the main process and never blocks the editor UI.

### Run Cometflow IDE for free

You can run the agent without paying. No paid key is needed.

- **OpenRouter** - free to create at https://openrouter.ai. Use models whose ids end in `:free`.
- **Google AI Studio** - free Gemini tier for Gemini models.

Steps:
1. Create a free API key at OpenRouter or Google AI Studio.
2. Open **Settings** in Cometflow and paste the key under **API keys** for OpenRouter or Gemini.
3. Open the model picker and choose a model marked **Free** or **Free tier (has limits)**.
4. Start chatting. Free tiers have rate limits.

![Model picker with Free badges](docs/screenshots/model-picker-free.png)

## Search and replace

Press `Ctrl+Shift+F`, click **Search** in the status bar, or run **Search in Folder…** from the command palette. The search view replaces the explorer sidebar while it is open.

- **Query options:** case-sensitive and regular-expression toggles, plus comma-separated **include** and **exclude** globs (`*` matches inside one folder, `**` across folders, `?` matches one character). `node_modules`, `.git`, `dist`, and `build` are always skipped, along with binary files, non-UTF-8 files, and files over 1.5 MB.
- **Results** are grouped by file with a match count and line numbers. The matching text is highlighted. Click a result to open the file at that line and column.
- **Replace:** enter replacement text, then **Replace all** or the per-result replace button. A confirm dialog shows the exact number of files and matches that will change before anything is written. After replacing, open tabs are reloaded; a tab with unsaved changes is left alone and you are told why.
- Search and replace run in the main process against the real files in the open folder, so nothing outside the folder can be read or changed.

## Apply AI code to files

When a chat reply contains a fenced code block whose info string names a file, the block shows an **Apply to file** button next to **Copy**. Accepted info strings include `ts title="src/app.ts"`, `ts file=src/app.ts`, `ts path: src/app.ts`, and a bare path such as `ts src/app.ts`.

1. Click **Apply to file**. Cometflow reads the current file and builds a line-by-line diff.
2. The preview shows whether this changes an existing file or creates a new one (only inside an open folder, and only inside an existing parent folder), with `+`/`-` counts and colored diff lines.
3. Nothing is written until you press **Apply to file** in the dialog. **Cancel** (or Escape) closes the preview without touching the file.
4. After applying, the file on disk is written and an open, clean tab for it reloads. A tab with unsaved changes is not overwritten; you are told to save or discard it first.

The button appears only when a folder is open in Code mode and the reply has finished streaming. Absolute paths, `..`, and URL-like targets are rejected by the shared parser and by the main process.

## Spec mode

In **Agent → Spec**, describe the task and click **Draft spec**. The draft streams from the configured model; you can stop it mid-stream and retry. You can edit it, then **Approve and save** it to `docs/specs/` after one confirm. Saved specs are included in agent context. If no model is configured, a clear message with a button to model settings appears.

See [Spec mode](docs/screenshots/spec-panel.png) for a drafted spec with a goal line and numbered steps.

## Custom agents

Define custom agents in `.cometflow/agents.json` with a name, description, system prompt, model, and allowed tools. In **Agent → Agents**, the panel lists built-in agents (each with a one-line description and model pick) above the custom agents; add or remove custom agents below. Delete is offered only for custom agents.

See [Custom agents](docs/screenshots/custom-agents.png) for a custom agent listed in the Custom agents panel.

## Inline edit

Select code in the editor and press `Ctrl+K`. Describe the change, click **Apply**, and review the inline diff on the selected lines. **Accept** replaces only the selected text with the result and marks the file dirty; the file is written only when you save. **Reject** leaves the buffer unchanged. A second trigger while a diff is open shows "An inline edit is already open." If there is no model or the request fails, a readable line with **Retry** appears in the same place.

See [Inline edit](docs/screenshots/inline-edit.png) for the prompt field and the proposed change.

## GitHub Source Control

Switch to **Source** (the branch icon) in the activity bar to open **GitHub Source Control & Sync**. It uses the `git` program on your computer. If git is missing, the panel says so and links to the download; it never fakes a result.

- **Connect GitHub** signs in with GitHub's official device flow. Cometflow shows a code and a button that opens `github.com/login/device`, polls until you approve, and then shows your avatar and a Sign out action. The token is stored encrypted with Electron `safeStorage` (the system keyring) and never appears in logs, arguments, or the UI. You never type a token into the app.
  - **No setup is needed:** Cometflow ships with its public GitHub OAuth app Client ID, so **Connect GitHub** works out of the box. The client ID is public and there is no client secret. The environment variable `COMETFLOW_GITHUB_CLIENT_ID` overrides the default, and the panel's optional **Use a different client ID** form saves another ID in local settings (leave it empty and save to return to the default). The panel shows which source is in use: default, settings, or environment.
- **Repository** detects the git repository of the folder open in Code mode (including a parent repository) and shows the current branch, remote URL, and ahead/behind counts. When the folder is not a repository, you can **Clone Repository** (GitHub URL, target folder picker, live progress) or **Initialize repository**. Remote URLs can be added or changed in the panel.
- **Changes** lists staged, modified, untracked, deleted, renamed, and conflicting files. Tick a file to stage or unstage it, use **Stage all** / **Unstage all**, and click a file to see its real git diff.
- **Commit** takes a message and creates a commit from the staged files. **Commit & push** commits and pushes in one action. Nothing is committed until you click.
- **Push**, **Pull**, **Sync**, and **Fetch** report what git actually did. **Sync** pulls, then pushes. If a pull hits a merge conflict, the panel says a conflict exists, lists the files, and offers **Abort merge** (with a confirm); the Merge conflict card also lets you open the files in the editor.
- **Branches** lists local and remote branches, creates a branch, switches branches, checks out a remote-only branch as a local tracking branch, and pulls the latest into the current branch.
- **History** lists commits on the current branch; select one to see the author, time, message, and the files it changed.
- Git over HTTPS uses the stored GitHub token through a per-user askpass helper that reads the token from an environment variable. The token is never passed as a command argument. Sign out, Abort merge, and Clone ask for confirmation first.

## Stack

- **Electron** + **React** + **TypeScript** + **Vite** (through `electron-vite`)
- **electron-builder** for the Windows installer (NSIS) and portable EXE
- Plain CSS with local design tokens; no UI framework
- Local JSON files for settings and chat history

Electron was chosen over Tauri for this milestone because it gives one Node-based codebase for the UI, local files, and Ollama HTTP calls, and it packages a Windows EXE with standard tooling. Tauri would produce a smaller binary, but it adds a Rust toolchain and makes Windows cross-builds harder.

## Project structure

```text
src/
  main/                     Electron main process (Node)
    app-shell/              Window creation, navigation rules, right-click menu
    ai-providers/           Provider contract, Ollama HTTP client, and cloud provider adapters
    files/                  Project folder access, path checks, file guards
    git/                    System git runner, askpass helper, GitService (status, diff, commit, push/pull/sync, clone)
    github/                 GitHub device-flow sign-in, encrypted token store
    search/                 Project-wide search and replace service
    packages/               pip and npm package listing and job runner
    terminal/               Real shell sessions tied to the open folder
    models/                 Ollama client: list, pull with progress, delete
    model-manager/          Connects settings to providers; detects models
    session/                editor-session.json store (last folder and tabs)
    settings/               settings.json store
    workspace/              workspace.json store (chat threads)
    storage/                Atomic JSON file helper
    ipc/                    Typed IPC handlers, stream forwarding, input checks
    index.ts                App lifecycle
  preload/                  The only bridge exposed to the UI (window.cometflow)
  renderer/src/
    app-shell/              App layout, sidebar, title bar, theme, toast
    model-manager/          Model picker and catalog hook
    workspace/              Empty state, thread list, workspace state hook
    chat/                   Chat view, Markdown rendering, composer, apply-code diff dialog, chat hook
    editor/                 Monaco setup, explorer, tabs, search view, status bar, quick pick, problems
    github/                 GitHub Source Control & Sync panel, diff view, git hook
    packages/               Packages panel and package state hook
    terminal/               Terminal panel, tabs, and terminal state hook
    models/                 Models panel and model state hook
    settings/               Settings dialog and settings hook
  shared/                   Types, IPC channels, sanitizers, editor and project logic
build/                      App icon files
```

The UI has no Node access and no network access. All model calls (Ollama and cloud) and disk writes happen in the main process. The preload script exposes a small typed API on `window.cometflow`.

## Requirements

- Windows 10 or 11 (the app also runs in development on Linux and macOS)
- Node.js 22.12 or newer and npm
- [Ollama](https://ollama.com/download) for local models
- [Git](https://git-scm.com/downloads) for the GitHub Source Control & Sync panel (the rest of the app works without it)
- Optional: Python with pip for the Python side of the Packages panel, and Node.js with npm for the Node side and `npm` Run actions. The panel says so with install links when either is missing.

## Setup

```bash
git clone https://github.com/X-Studios-ops/Cometflow-Code-IDE.git
cd Cometflow-Code-IDE
npm ci
npm run dev
```

If the Electron binary was not downloaded during install (some npm configurations skip install scripts), run:

```bash
node node_modules/electron/install.js
```

Then make sure Ollama is running and has at least one model:

```bash
ollama pull qwen2.5-coder:7b
ollama list
```

Cometflow checks `http://127.0.0.1:11434` by default. Change the address in **Settings** if your Ollama server uses another host or port.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app in development mode with hot reload |
| `npm run typecheck` | Type-checks the main/preload code and the renderer |
| `npm run lint` | Runs ESLint over the whole project |
| `npm test` | Runs the Vitest tests for editor, file, search, packages, terminal, apply-code, models, settings, session, git, and GitHub auth logic |
| `npm run build` | Type-checks, then builds `out/` |
| `npm start` | Runs the production build |
| `npm run dist:win` | Builds the Windows installer and portable EXE into `release/` |
| `npm run dist:win:dir` | Builds an unpacked Windows app folder into `release/` |

`npm run dist:win` is meant to run on Windows (or on Linux with Wine installed). The GitHub Actions workflow `.github/workflows/build-windows.yml` runs it on a Windows runner and uploads the EXE files as artifacts.

## Where your data lives

On Windows:

```text
%APPDATA%\Cometflow IDE\settings.json
%APPDATA%\Cometflow IDE\workspace.json
%APPDATA%\Cometflow IDE\editor-session.json
%APPDATA%\Cometflow IDE\github-auth.json
%APPDATA%\Cometflow IDE\git\
```

On Linux: `~/.config/Cometflow IDE/`. On macOS: `~/Library/Application Support/Cometflow IDE/`.

`github-auth.json` holds the GitHub sign-in. The token inside it is encrypted with Electron `safeStorage` (the system keyring) and cannot be read on another computer. The `git` folder holds the small askpass helper script that git calls for HTTPS credentials; the script contains no token.

Set `COMETFLOW_USER_DATA` to use a different folder, for example while developing or testing. The app ships with a default GitHub OAuth client ID, so sign-in works without configuration; set `COMETFLOW_GITHUB_CLIENT_ID` only to override that default.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report a bug or request a feature in the [issue tracker](https://github.com/X-Studios-ops/Cometflow-Code-IDE/issues).

## License

[MIT](LICENSE) © 2026 X Studios Ops
