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
| `src/main/git/` | System git runner, askpass helper, `GitService` (status, diffs, staging, commit, push/pull/sync, branches, clone) |
| `src/main/github/` | GitHub device-flow sign-in and the encrypted token store |
| `src/main/search/` | Project-wide search and replace over the open folder |
| `src/main/packages/` | pip and npm package listing, install, upgrade, and uninstall jobs |
| `src/main/terminal/` | Real shell sessions tied to the open folder |
| `src/main/models/` | Ollama client: list, pull with progress, delete |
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
| `src/renderer/src/github/` | GitHub Source Control & Sync panel, diff view, git state hook |
| `src/renderer/src/packages/` | Packages panel and package state hook |
| `src/renderer/src/terminal/` | Terminal panel, tabs, and terminal state hook |
| `src/renderer/src/models/` | Models panel and model state hook |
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
- Source Control sign-in: with no configuration, the panel says the default client ID is in use (no OAuth-app setup text is shown). **Connect GitHub** shows a device code, opens `github.com/login/device`, and finishes with your avatar after you approve. **Sign out** asks first and removes the saved sign-in. Set `COMETFLOW_GITHUB_CLIENT_ID` and confirm the panel reports the environment as the source.
- Terminal: open it from the status bar and with `Ctrl+\``. Run a command, confirm output streams into the scrollback, create a second tab, switch tabs, **Clear**, **Kill**, and confirm the tab ends. Use a Run action (`npm run dev`, `npm start`, `npm test`, `python main.py`). Confirm the working directory is the open folder, change folders and confirm terminals close. Drag the panel edge to resize.
- Packages: open **Packages** and confirm the pip list appears, the Node list appears when the folder has `package.json`, and search and the manager filter work. Install a small package, upgrade it, and uninstall it while watching live output. Rename or hide `python`/`npm` from `PATH` and confirm the panel states what is missing with an install link.
- Search and replace: press `Ctrl+Shift+F`, search with include/exclude globs, case and regex toggles, click a result and confirm the file opens at the line, then **Replace all** and **Replace one** with the confirm dialog's file and match counts. Confirm open tabs reload and a dirty tab is left untouched.
- Apply AI code: ask the model for a code block with a file path (for example ` ```ts title="src/demo.ts" `), confirm **Apply to file** appears only after the reply finishes, open the diff preview, press **Cancel** and confirm the file is unchanged, then apply and confirm the file on disk and the open tab update. Test an existing file and a new file.
- Models: open **Models**, confirm detection, installed list, and the catalogue. Pull a small model, watch progress, cancel, and retry. Delete a model (confirm). Use a model and confirm chat still works.
- Stability: break a panel (for example by temporarily throwing in a component) and confirm the rest of the app stays usable. Open **Help > Open log file** and confirm the log opens. Use **Help > Copy details** from an error fallback.
- Onboarding: clear local storage or use a fresh data folder, confirm the welcome shows once, skip it, then reopen it from **Help > Show welcome**.
- Updates: use **Help > Check for updates** and confirm it opens the release page only when a newer version exists; confirm no download happens.
- Settings: change theme, font size, tab size, terminal shell, and git author details; confirm they persist and apply live, and that **Restore defaults** asks for confirmation. Pull a small model (for example `qwen2.5-coder:1.5b`), watch progress, cancel, and retry. Delete a model (confirm). Use a model and confirm chat still works. Stop Ollama or hide `ollama` from PATH and confirm the panel reports it with the download link and **Retry**.
- Source Control repository: open a folder that is a git repository and confirm the branch, remote, and ahead/behind counts. Open a plain folder and confirm **Initialize repository** works, and **Clone Repository** clones a GitHub repository with progress and opens the new folder. Remove git from `PATH` and confirm the panel says git is missing and links to the download.
- Source Control changes: edit, add, and delete files; confirm the groups, status letters, and diff previews. Stage and unstage single files and all files. Commit with an empty message and with nothing staged and confirm both are refused. Run **Commit & push** and check the remote.
- Source Control remote: **Push**, **Pull**, **Fetch**, and **Sync** against a real remote. Change the same file in two clones to create a conflict and confirm Pull reports the conflict, lists the files, and **Abort merge** asks first.
- Source Control branches and history: create a branch, switch branches, check out a remote-only branch, and pull the latest. Select commits in History and confirm author, time, message, and changed files.

## Agent mode manual test checklist

- Open **Agent** from the activity bar. With no folder open, confirm it says to open a folder first. With no model selected, confirm it says to choose a model.
- Enter a task and run with scope Whole project. Confirm status shows Thinking, then Reading files, then Ready to review.
- Confirm the plan summary and a list of proposed files appear, each with new/edited/deleted, diff, and + / - counts.
- Uncheck one file, use Reject all, then Approve all; confirm checkboxes behave.
- Apply approved and confirm only checked files change on disk, clean open tabs reload, and dirty tabs are left alone.
- Confirm the summary shows files changed and lines added/removed.
- Run Undo last agent change, confirm the dialog, and verify files restore.
- Cancel a run while it is thinking or reading and confirm nothing changes.
- Include a task that names a `.env` file and confirm the agent stops with a clear warning.
- Try a reply that is not valid JSON (for example by using a very small model) and confirm a readable error with Retry appears and nothing is applied.
- Confirm no files under `node_modules`, `.git`, `dist`, or `build` are proposed or sent to the model.

## Language features manual test checklist

- Open a TypeScript or JavaScript file on a fresh install and confirm hover, completion, go to definition, references, document symbols, rename, and diagnostics work without installing a language server.
- Open a Python file and confirm either Python diagnostics appear or the honest "Python tooling missing" state shows.
- Run Format on save and Format Document for TypeScript and Python files.
- Run Lint project and confirm ESLint messages appear in Problems with rule ids.
- Confirm node_modules and build output are not linted.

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
