# Contributing to Cometflow IDE

Thanks for helping build Cometflow. This guide keeps contributions small, local-first, and easy to review.

## Ground rules

- **Local-first.** The app must work without an account, a paid API, or a cloud service.
- **No telemetry.** Do not add analytics, crash reporting, or remote logging.
- **Real features only.** Do not add disabled buttons, fake data, or placeholder links.
- **Keep the trust boundary.** The renderer has no Node or network access. Ollama requests and file writes belong in `src/main/`. Add new IPC calls to `src/shared/contracts.ts`, `src/main/ipc/register-ipc.ts`, and `src/preload/index.ts`, and validate every payload in the main process.
- **Ask before adding a dependency.** Prefer the platform and packages already in `package.json`.

## Set up

1. Install Node.js 22.12 or newer.
2. Install Ollama from <https://ollama.com/download> and pull at least one model, for example `ollama pull qwen2.5-coder:7b`.
3. Clone the repository and run the app:

   ```bash
   git clone https://github.com/X-Studios-ops/Cometflow-Code-IDE.git
   cd Cometflow-Code-IDE
   npm install
   npm run dev
   ```

Use `COMETFLOW_USER_DATA=/tmp/cometflow-dev npm run dev` to keep test settings and chats away from your real data.

## Where code goes

| Folder | Responsibility |
| --- | --- |
| `src/main/app-shell/` | Window, title bar, right-click menu, external links |
| `src/main/ai-providers/` | Provider contract and provider clients (Ollama today) |
| `src/main/files/` | Project folder access: listing, read/write, search, path containment |
| `src/main/model-manager/` | Chooses the provider, detects models, prepares chat context |
| `src/main/session/` | Local editor session store (last folder and open tabs) |
| `src/main/settings/` | Local settings store |
| `src/main/workspace/` | Local chat history store |
| `src/main/ipc/` | IPC handlers, streaming, input validation |
| `src/preload/` | Typed bridge for the UI |
| `src/renderer/src/app-shell/` | Layout, sidebar, theme, shared UI |
| `src/renderer/src/model-manager/` | Model picker and model state |
| `src/renderer/src/workspace/` | Empty state, thread list, thread state |
| `src/renderer/src/chat/` | Messages, Markdown, composer, streaming state |
| `src/renderer/src/editor/` | Monaco setup, explorer, tabs, status bar, quick pick, problems, dialogs |
| `src/renderer/src/settings/` | Settings dialog and state |
| `src/shared/` | Types and helpers used by both sides; tests live next to the logic they cover |

## Adding another local provider

1. Implement `AiProvider` from `src/main/ai-providers/provider.ts`.
2. Add it to `ModelManager.createProvider` and `detect` in `src/main/model-manager/model-manager.ts`.
3. Generalize the provider label and provider choice in settings if needed.
4. Do not put provider HTTP calls in the renderer.

Keep provider code free of UI concerns, and keep UI components free of `fetch` calls.

## Before you open a pull request

Run:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Then test by hand with Ollama running and stopped:

- Ollama offline: the picker says so, offers a real download link, and “Check again” works after Ollama starts.
- Ollama online: installed models appear. Selecting one saves the choice.
- Chat: a reply streams in, **Stop** stops it, Markdown and code blocks render, copy buttons work.
- Models: switch models in a saved conversation and confirm the earlier messages are sent as context.
- Chats: start a new chat, switch between chats, delete one, then restart the app and confirm history returns.
- Settings: change the address, system prompt, temperature, and Enter-to-send; save, restart, and confirm they persist.
- Errors: pulling the selected model from Ollama and sending a message shows a clear error, not a crash.
- Editor: open a folder, expand it, and open a file from the tree. Edit it, confirm the dirty dot appears, save with `Ctrl+S`, and check the file on disk. Reload the app and confirm the folder and tabs return.
- Editor guards: try a file over 1.5 MB, a binary file (for example a PNG), and a folder with `node_modules`. The first two show a clear message; the third stays hidden until you turn on **Settings → Editor → Show ignored folders**.
- Editor file actions: create a file and a folder, rename one, delete one (confirm first), and refresh the explorer.
- Editor shortcuts: `Ctrl+P`, `Ctrl+F`, `Ctrl+Shift+P`, `Ctrl+W` on a tab with unsaved changes, word wrap, font size, minimap, and the theme switch.
- Problems: open a TypeScript or JSON file with a real mistake and confirm the problems panel lists it with the correct line; fix it and confirm the entry goes away.

## Style

- TypeScript strict mode is on. Avoid `any`.
- Match the existing comment style: explain why, not what.
- Keep components small and put shared logic in hooks or `src/shared/`.
- Do not commit build output (`out/`, `release/`) or your local data folder.

## Commits and pull requests

- Report bugs and propose changes in the [issue tracker](https://github.com/X-Studios-ops/Cometflow-Code-IDE/issues).
- Keep each pull request focused on one change.
- Say what you changed, why, and how you tested it. Include a screenshot for visible UI changes.
- Link an issue when one exists. No issue is required for small fixes.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
