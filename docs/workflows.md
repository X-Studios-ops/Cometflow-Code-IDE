# Workflows

- Workflows are saved as .cometflow/workflows/<name>.json.
- Step kinds: task, shell, git-commit, git-push, deploy, test.
- Steps run in order. Stop on failure unless continueOnError is true.
- git push and deploy ask for approval.