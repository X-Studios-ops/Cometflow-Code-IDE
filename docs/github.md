# GitHub and collaboration

## Pull requests

- List open and closed pull requests for the current repository.
- Open one to see the description, changed files with patches, checks, and review comments.
- Create a pull request from the current branch with title, body, base, and draft toggle.
- Add a review comment on a file and line.
- Submit a review with approve, comment, or request changes after confirmation.
- AI helpers generate commit messages, PR descriptions, and review findings; drafts are shown first.

## Issues

- List issues with open, closed, assigned, and label filters.
- Open, create, and edit issues.
- Link an issue to an agent task from its button.

## Branches and commits

- Compare branches for ahead and behind counts and commits.
- Create a branch from a commit or HEAD and switch with a clean-tree check.
- View a simple commit graph and history details.
- Stash push, list, pop, and drop.
- Cherry-pick a commit with a clear conflict error.

## Actions and CI

- List workflow runs with status and conclusion.
- Open a run to see jobs and steps.
- Fetch job logs with copy support.
- Explain a failed job with AI from the log tail.

## Screens

- GitHub activity view has tabs for pull requests, issues, actions, branches, stash and conflicts.
- Each tab loads real data and shows empty states and errors.

## Safety

- GitHub tokens stay in safeStorage and are never logged or written to the workspace.
- Push, merge, review submit, and cherry-pick require confirmation with the target branch named.
- 403 responses show GitHub's message and needed changes.
- Rate limits show the reset time instead of retrying.