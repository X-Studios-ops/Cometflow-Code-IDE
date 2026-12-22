# Extensions

Cometflow loads extensions from the per-user `plugins` folder inside Electron `userData`.

## Folder layout

Each extension is a folder with a `manifest.json` and a JavaScript entry file:

```
plugins/
  hello-plugin/
    manifest.json
    index.js
```

## Manifest fields

- `id`: unique slug
- `name`: display name
- `version`: version string
- `description`: short description
- `main`: entry file relative to the extension folder
- `activationEvents`: optional list of activation triggers
- `contributes.commands`: list of commands with `id`, `title`, optional `keybinding`

## Host API

The entry file exports `activate(api)`. The host passes a minimal API:

- `registerCommand(id, handler)`
- `showMessage(message)`
- `getActiveWorkspacePath()`
- `storage.read(key)` / `storage.write(key, value)`
- `registerSettingsTab(tab)`
- `onDispose(cleanup)`: run a cleanup function when the extension is disabled or reloaded
- `notifications` (read-only)

`activate(api)` can also return a cleanup function (or an object with `dispose()`). The host calls it before it disables or reloads the extension, and clears that extension's command handlers and settings tabs.

Plugins cannot use Node or Electron APIs directly.

## Install

Copy an extension folder into `userData/plugins`, then use the Extensions view to enable it or reload.