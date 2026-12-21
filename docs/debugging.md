# Debugging

## What works today

- Debug activity view with start, pause, continue, step, and stop controls.
- Node and TypeScript: spawn `node --inspect-brk=0` and talk to the real Node inspector websocket protocol.
- Breakpoints are sent to the Node inspector.
- Variables, call stack, watches, and evaluation are partially wired.

## Required installs

- Node: no extra install.
- Python: `python3 -m pip install debugpy`. Debugpy is detected. Python DAP sessions are not wired in this build, so Start stays disabled with a clear message.

## Notes

- There is no simulated debugger. If no back end is available, the debug view says so.
- Child processes are killed on stop, window close, and app quit.