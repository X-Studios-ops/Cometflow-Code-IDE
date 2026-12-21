# Security

- Secret scanner checks workspace files for common token patterns.
- API key leak scan checks saved keys against tracked files.
- Dependency audit runs the real package manager audit command.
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
