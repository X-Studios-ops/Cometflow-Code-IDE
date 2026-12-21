# Web and app development tools

## Preview

- Runs the workspace dev server using a command from package.json.
- Shows the detected localhost URL in an embedded webview.
- Viewport buttons switch desktop, tablet, and mobile widths.
- Network inspection is limited to what the embedded page exposes; no fake network list is shown.

## API client

- Send HTTP requests with method, URL, headers, and body.
- Use `{{variable}}` substitution from env profiles.
- Secrets should stay in local settings, not committed files.

## Data tools

- JSON and YAML validation, formatting, and minification.
- SQLite browser opens `.db` files and runs read queries.
- Write queries require confirmation.