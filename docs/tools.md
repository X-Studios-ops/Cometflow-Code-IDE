# Developer tools

## Task automation
- Reads `.cometflow/tasks.json` and VS Code style `tasks.json`.
- Runs commands in the terminal and shows exit code.

## Templates
- Empty, Node TypeScript, Python, static site, Electron.
- Templates create files only. They do not install dependencies.

## Language environments
- Python venv detection and creation.
- Node version from `.nvmrc` or `.node-version`. No automatic install.
- Package manager from lockfile.

## Preview tools
- Markdown preview uses react-markdown.
- Mermaid: renderer not installed by default; source is shown.
- Notebook: read-only unless a Python kernel is available.

## Remote and infrastructure
- Detects docker, docker compose, wsl, ssh, sftp.
- Lists WSL distros and containers when available.
- SSH profiles store host, user, port, key path only.
- SFTP lists remote folders.

## Screens

- Tasks panel reads .cometflow/tasks.json and .vscode/tasks.json.
- Template dialog creates files in an empty folder.
- Status bar shows package manager, Node version and venv.

## Out of scope
- No automatic installation.
- No cloud deployment.