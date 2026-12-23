# Time Machine

- Checkpoints are stored in userData/checkpoints/<workspace-hash>/.
- Each checkpoint stores file copies before a change under `<checkpoint>/files/`, keeping the workspace-relative folder layout. Two different paths (for example `src/foo.ts` and `src__foo.ts`) never share one stored file.
- Older checkpoints that stored files flat with `__` are still read and restored as a fallback.
- Checkpoint ids must match `digits-slug` (lowercase letters, digits and dashes only). Other ids are rejected. Restore also rejects paths that escape the open folder, including absolute paths, `..`, percent-encoded separators and symlinks.
- Checkpoint writes use a temporary file and rename. A failed write leaves no partial checkpoint behind.
- Cap: 100 checkpoints or 200 MB. Oldest are pruned first.
- Restore asks for confirmation and restores only selected files.
