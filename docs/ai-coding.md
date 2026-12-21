# AI coding guide

## Actions

- Explain code: reads the selected code and explains it. Read-only.
- Fix code: returns corrected code and shows a diff before writing.
- Refactor code: returns cleaner code and shows a diff before writing.
- Generate from comment: creates code from a comment.
- Generate docs: adds documentation comments and shows a diff.
- Suggest imports: adds missing import lines.
- Explain diagnostic: explains an error and suggests a fix.

## What gets sent

- The selected code or file content you include.
- Mentioned files, folders, selection, or terminal output.
- Relevant files found by automatic context when enabled.

## What is never sent

- Files in ignored folders.
- Hidden paths and .env files.
- Key and certificate files.
- Anything matching .cometflowignore.

## Context compression

- Older chat messages are replaced with a short summary when the chat grows.
- The newest messages stay unchanged.
- You can turn compression off in Settings.