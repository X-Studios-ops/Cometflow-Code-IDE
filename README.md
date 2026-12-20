# Cometflow IDE

An open-source, local-first AI development workspace for Windows. Cometflow IDE is a project by [X Studios Ops](https://github.com/X-Studios-ops).

Cometflow runs as a desktop app and talks to models on your own machine through [Ollama](https://ollama.com). There are no Cometflow accounts, no telemetry, and no paid API keys. GitHub sign-in is optional and only used when you connect a repository. Switch models at any time without losing the conversation.

## What works in this milestone

- A light desktop shell with a Windows title bar, activity bar, sidebar, and conversation view.
- Ollama detection: shows whether the local server is reachable and lists installed models in a model picker.
- Model selection saved across restarts. The conversation is kept when you switch models.
- Streaming chat with any selected local model, with Markdown, code blocks, copy buttons, and a stop button.
- Local chat history saved on the device. Delete a chat or start a new one from the sidebar.
- Settings dialog for the Ollama address, system prompt, temperature, Enter-to-send, and editor options. Settings are saved locally.
- Code mode with a real Monaco editor, a real folder tree opened from disk, tabs, quick open, find, a command palette, word wrap, font size, and a problems panel.
- A GitHub Source Control & Sync panel: GitHub device-flow sign-in, repository detection, clone and init, changes with diffs and staging, commits, push, pull, sync, branches, and history.

Not built yet: a terminal, tool use or AI edits in the editor, model downloads inside the app, and providers other than Ollama.

## Code editor

Switch to **Code** from the activity bar. Chat keeps running in the background; open tabs and the folder stay as you left them.

- **Monaco editor** with TypeScript, JavaScript, HTML, CSS, JSON, Markdown, Python, and shell syntax highlighting, line numbers, a minimap, light and dark editor themes, and a status bar (line, column, language, file size).
- **Open Folder** uses the native folder picker. The explorer shows the real tree with expand/collapse, icons by file type, a filter box, and refresh. You can create files and folders, rename, and delete (with a confirm first).
- **Guards instead of broken tabs.** Files over 1.5 MB, binary files, and files that are not UTF-8 text are not opened; the editor shows a clear message instead.
- **Tabs** with a dirty dot per file, a close button that asks before dropping unsaved changes, and a saved session that reopens the last folder and tabs on start.
- **Quick open** (`Ctrl+P`) jumps to a file by name; **find** (`Ctrl+F`) searches inside the current file; the **command palette** (`Ctrl+Shift+P`) runs the editor actions from this batch.
- **Problems panel** shows real diagnostics from Monaco's own language services for open TypeScript, JavaScript, JSON, CSS, and HTML files. It never invents errors, and it says so when a file type is not checked.
- **Settings → Editor** controls the editor theme, word wrap, minimap, font size (10 to 28), and whether `node_modules`, `.git`, `dist`, and `build` appear in the explorer and quick open (hidden by default).

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+P` | Quick open a file by name |
| `Ctrl+Shift+P` | Command palette |
| `Ctrl+F` | Find in the current file |
| `Ctrl+S` | Save the current file |
| `Ctrl+Shift+S` | Save all unsaved files |
| `Ctrl+W` | Close the current tab (asks if it has unsaved changes) |

On macOS, use `Cmd` instead of `Ctrl`.

### Limits

- The editor reads and writes plain UTF-8 text files inside the open folder only. Every path from the UI is checked in the main process, including symlinks, so nothing outside the folder can be read or written.
- One file can be up to 1.5 MB to open and 4 MB of text to save. Quick open scans up to 20,000 files, and up to 50 tabs stay open at once.
- Editor settings and the last session are saved in separate local files. Nothing is uploaded.

## GitHub Source Control

Switch to **Source** (the branch icon) in the activity bar to open **GitHub Source Control & Sync**. It uses the `git` program on your computer. If git is missing, the panel says so and links to the download; it never fakes a result.

- **Connect GitHub** signs in with GitHub's official device flow. Cometflow shows a code and a button that opens `github.com/login/device`, polls until you approve, and then shows your avatar and a Sign out action. The token is stored encrypted with Electron `safeStorage` and never appears in logs, arguments, or the UI. You never type a token into the app.
  - Sign-in needs a GitHub OAuth app **Client ID** (public, no secret). Create one at [GitHub developer settings](https://github.com/settings/developers) with **Enable Device Flow** ticked, then paste the Client ID under Connect GitHub. You can also set `COMETFLOW_GITHUB_CLIENT_ID` before starting the app. Without a client ID, the panel shows these setup steps instead of a dead button.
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
    ai-providers/           Provider contract + Ollama HTTP client
    files/                  Project folder access, path checks, file guards
    git/                    System git runner, askpass helper, GitService (status, diff, commit, push/pull/sync, clone)
    github/                 GitHub device-flow sign-in, encrypted token store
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
    chat/                   Chat view, Markdown rendering, composer, chat hook
    editor/                 Monaco setup, explorer, tabs, status bar, quick pick, problems
    github/                 GitHub Source Control & Sync panel, diff view, git hook
    settings/               Settings dialog and settings hook
  shared/                   Types, IPC channels, sanitizers, editor and project logic
build/                      App icon files
```

The UI has no Node access and no network access. All Ollama calls and disk writes happen in the main process. The preload script exposes a small typed API on `window.cometflow`.

## Requirements

- Windows 10 or 11 (the app also runs in development on Linux and macOS)
- Node.js 22.12 or newer and npm
- [Ollama](https://ollama.com/download) for local models
- [Git](https://git-scm.com/downloads) for the GitHub Source Control & Sync panel (the rest of the app works without it)

## Setup

```bash
git clone https://github.com/X-Studios-ops/Cometflow-Code-IDE.git
cd Cometflow-Code-IDE
npm install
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
| `npm test` | Runs the Vitest tests for editor, file, settings, session, git, and GitHub auth logic |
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

Set `COMETFLOW_USER_DATA` to use a different folder, for example while developing or testing. Set `COMETFLOW_GITHUB_CLIENT_ID` to supply the GitHub OAuth app client ID without saving it in settings.

If you point the Ollama address at a server on another machine, chats go to that server. The Settings dialog warns when the address is not on this computer.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report a bug or request a feature in the [issue tracker](https://github.com/X-Studios-ops/Cometflow-Code-IDE/issues).

## License

[MIT](LICENSE) © 2026 X Studios Ops
