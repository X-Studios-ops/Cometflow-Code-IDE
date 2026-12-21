# Security

- Secret scanner checks workspace files for common token patterns.
- API key leak scan checks saved keys against tracked files.
- Dependency audit runs the real package manager audit command.
- License check reads direct dependency license fields.
- Electron protections: contextIsolation on, nodeIntegration off, sandbox on, limited navigation.
Screens: Security view scans workspace, runs audit, lists licenses.
