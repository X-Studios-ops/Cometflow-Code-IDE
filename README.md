# Cometflow IDE

An open-source, local-first AI development workspace for Windows. Cometflow IDE is a project by [X Studios Ops](https://github.com/X-Studios-ops).

Cometflow runs as a desktop app and talks to models on your own machine through [Ollama](https://ollama.com). There are no accounts, no telemetry, no cloud sync, and no paid API keys. Switch models at any time without losing the conversation.

## What works in this milestone

- A light desktop shell with a Windows title bar, sidebar, and conversation view.
- Ollama detection: shows whether the local server is reachable and lists installed models in a model picker.
- Model selection saved across restarts. The conversation is kept when you switch models.
- Streaming chat with any selected local model, with Markdown, code blocks, copy buttons, and a stop button.
- Local chat history saved on the device. Delete a chat or start a new one from the sidebar.
- Settings dialog for the Ollama address, system prompt, temperature, and Enter-to-send behavior. Settings are saved locally.

Not built yet: editing files in a project folder, terminal or tool use, model downloads inside the app, and providers other than Ollama.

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
    model-manager/          Connects settings to providers; detects models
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
    settings/               Settings dialog and settings hook
  shared/                   Types, IPC channels, sanitizers, small helpers
build/                      App icon files
```

The UI has no Node access and no network access. All Ollama calls and disk writes happen in the main process. The preload script exposes a small typed API on `window.cometflow`.

## Requirements

- Windows 10 or 11 (the app also runs in development on Linux and macOS)
- Node.js 22.12 or newer and npm
- [Ollama](https://ollama.com/download) for local models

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
```

On Linux: `~/.config/Cometflow IDE/`. On macOS: `~/Library/Application Support/Cometflow IDE/`.

Set `COMETFLOW_USER_DATA` to use a different folder, for example while developing or testing.

If you point the Ollama address at a server on another machine, chats go to that server. The Settings dialog warns when the address is not on this computer.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report a bug or request a feature in the [issue tracker](https://github.com/X-Studios-ops/Cometflow-Code-IDE/issues).

## License

[MIT](LICENSE) © 2026 X Studios Ops
