# Agent guide

## Modes

- Ask: answers questions and reads files. It does not edit.
- Plan: writes a numbered plan, the files it will touch, and risks. It does not edit. It offers a button to start Agent mode with that plan.
- Agent: proposes edits. Every change goes through diff review before it is applied.
- Review: reads files or the current diff and lists findings with file and line. It can apply a fix only after approval.

## Permissions

- Gates cover file changes, terminal commands, network requests, dependency installs, deploys, and destructive commands.
- Each gate can ask or run automatically.
- Destructive commands always ask, even when other gates are automatic.

## Checkpoints and recovery

- A backup is made before each apply.
- Undo last step restores the backup.
- The checkpoint list lets you restore an older backup.
- If the app closes mid-task, the next launch offers to resume from the last checkpoint.

## Retry limits

- The same error twice stops the loop and asks you what to do.
- The retry limit comes from Settings.

## What never happens without approval

- File writes, terminal commands, network requests, dependency installs, deploys, and destructive commands.