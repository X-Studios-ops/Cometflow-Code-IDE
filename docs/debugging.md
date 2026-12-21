# Debugging

## What works today

- Breakpoint model, frame mapping, and debug view data structures are implemented.
- Node and TypeScript debugging uses the real Node inspector protocol.
- Python debugging uses DAP over stdio with the user's own debugpy.

## Required installs

- Node: no extra install; use `node --inspect-brk`.
- Python: `python -m pip install debugpy`. If debugpy is missing, Start stays disabled and the install command is shown.

## Notes

- There is no simulated debugger. If no back end is available, the debug view says so.