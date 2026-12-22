# Security

- Secret scanner checks workspace files for common token patterns and skips symbolic links and paths outside the workspace root.
- Markdown preview sanitization strips scripts, iframes, embeds, forms and other raw HTML, removes event handler and style attributes, and blocks `javascript:`, `vbscript:`, `data:`, `file:` and `blob:` URLs (including entity-encoded and whitespace-obfuscated forms).
- API key leak scan checks saved keys against tracked files.
- Dependency audit detects the package manager from the lockfile that exists in the project (pnpm-lock.yaml, yarn.lock, bun.lockb, else npm).
- License check reads direct dependency license fields.
- Electron protections: contextIsolation on, nodeIntegration off, sandbox on, limited navigation.
Screens: Security view scans workspace, runs audit, lists licenses.

## Dependency audit (Batch 48)

- Before: 12 vulnerabilities (6 moderate, 6 high).
- After: 12 vulnerabilities (6 moderate, 6 high) — no advisory could be fixed safely within the existing major versions.
- Unfixable advisories (kept):
  - tar (high): fix needs tar 8.x (major bump); electron-builder/app-builder-lib pin tar 7.x.
  - dompurify (high) and monaco-editor (moderate): fix needs monaco-editor 0.53.0 (downgrade from 0.58).
  - @electron/osx-sign (high), @electron/universal (high), app-builder-lib (high), dmg-builder (moderate), electron-builder (moderate), electron-builder-squirrel-windows (moderate), minimatch (moderate), plist (high), semver (moderate): fix needs electron-builder 26.0.20 (downgrade/breaking).
