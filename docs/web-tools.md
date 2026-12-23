# Web and app development tools

## Preview

- Runs the workspace dev server using a command from package.json.
- Shows the detected localhost URL in an embedded webview.
- Viewport buttons switch desktop, tablet, and mobile widths.
- Capture saves a PNG into screenshots/ in the workspace.
- Page console messages are shown in the output panel.
- Network inspection is not implemented; no fake network list is shown.

## API client

- Send HTTP requests with method, URL, headers, and body.
- Save requests into collections stored in .cometflow/api-collections.json.
- Request history is stored in local settings and capped at 100 entries.
- Named env profiles support {{var}} substitution.
- Secret values are stored in local settings and masked in the UI.
- WebSocket tab connects, sends messages, shows frames with timestamps, and closes cleanly.
- The production renderer has CSP connect-src 'none'. HTTP requests and WebSocket connections go through the main process, which enforces an explicit host allowlist (`API_ALLOWED_HOSTS` in `src/shared/api-client.ts`). Add extra hosts with the comma-separated `COMETFLOW_API_ALLOWED_HOSTS` environment variable; wildcards are ignored.
- Policy limits: https and wss only (http and ws only for localhost and 127.0.0.1), methods GET/POST/PUT/PATCH/DELETE/HEAD, max 50 headers, no hop-by-hop headers or CRLF in header values, 1 MB request body, 5 MB response body, 30 s request timeout, 10 s WebSocket connect timeout, 1 MB WebSocket message, at most 8 open sockets. Redirects are not followed.

## Data tools

- JSON and YAML validation, formatting, and minification.
- SQLite browser opens .db files and runs read queries.
- Write queries require confirmation.