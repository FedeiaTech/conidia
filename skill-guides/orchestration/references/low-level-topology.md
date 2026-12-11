# Low-level topology

```text
CONIDIA terminal create --worktree active --title <task_name> --command "<agent_command>" --json
CONIDIA terminal wait --terminal <handle> --for tui-idle --timeout-ms 60000 --json
CONIDIA orchestration dispatch --task <task_id> --to <handle> --inject
```

To give a Task to a terminal or chat Conidia did not start:

```text
CONIDIA orchestration worker-start --task <task_id> --terminal <handle> --json
```
