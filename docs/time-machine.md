# Time Machine

- Checkpoints are stored in userData/checkpoints/<workspace-hash>/.
- Each checkpoint stores file copies before a change.
- Cap: 100 checkpoints or 200 MB. Oldest are pruned first.
- Restore asks for confirmation and restores only selected files.