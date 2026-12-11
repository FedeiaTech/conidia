---
name: conidia-cli
description: >-
  Operate Conidia-managed worktrees, folder contexts, terminals, repos, automations, worktree
  comments, and Conidia's embedded browser through the `conidia` CLI. Use when the user says
  "$conidia-cli", "Conidia worktree", "child worktree", "spawn codex/claude in a worktree",
  "read/wait/send Conidia terminal", "handoff" / "handover" / "give this to another agent",
  "ask/tell/message another agent" (including an agent on a paired Conidia server), or
  "Conidia browser". Also use for opening, testing, screenshotting, or checking how a local or
  external web page renders while working in Conidia, unless the user or project names another
  browser tool; plain HTTP or API calls (curl, fetch) do not need it. Prefer it over raw git
  worktree, ad hoc PTYs, or Computer Use when Conidia state is involved. Use Computer Use only
  when a visible window needs GUI control that a CLI, filesystem, or API cannot do.
---

# Conidia CLI

This discovery stub loads the version-matched guide from the Conidia executable used for this session.

## Resolve the CLI for this session

Choose the executable once and reuse it for every later command:

- If the `CONIDIA_CLI_COMMAND` environment variable is set, use its value. Conidia exports it
  in sessions it starts when it knows their executable, such as WSL terminals and agent
  chats.
- Otherwise, in a dev checkout whose session exposes `CONIDIA_DEV_REPO_ROOT`, use `conidia-dev`.
- Otherwise, on Linux outside a Conidia-managed terminal, use `conidia-ide`. Never run bare
  `conidia` there — outside Conidia's terminals it normally resolves to the
  GNOME Conidia screen reader (`/usr/bin/conidia`) and starts speech on the user's machine.
- Otherwise, use `conidia`.

Below, `CONIDIA` is a placeholder for the executable you resolved. Substitute it before
running anything; do not create a shell variable or run `CONIDIA` literally. This works the
same way in POSIX shells, PowerShell, and cmd.exe.

If the selected executable cannot run, report its exact error and stop. Do not fall through
to another executable, which could silently target a different Conidia build. Exception: on
Windows, when `CONIDIA_CLI_COMMAND` or `CONIDIA_TERMINAL_HANDLE` is set (Conidia supplied the
executable), a sandboxed shell that reports it as not recognized or access denied before
Conidia itself runs cannot read Conidia's install. Re-run that command, and later Conidia commands,
with escalated permissions before giving up.

## Load the version-matched guide before running Conidia commands

```text
CONIDIA skills get conidia-cli
```

Run `skills get` as shown, without `--json`: `--json` packs the guide into one escaped line.
If your tool cuts the middle out of the guide, read only the missing line range rather than
loading the whole guide again. Prefer `--json` for other commands. Use the selected
executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while Conidia is busy or restarting: wait a
few seconds and retry the command. Before retrying a command that changes something, check
whether it already took effect, and reuse any request ID the error names. `CONIDIA open` can
bring Conidia's window to the front over the user's work, so never run it to retry a failed
command. Run it only when the user asks, or when Conidia is really not running:
`CONIDIA status --json` reports `result.app.running: false` and no `result.app.restarting`, or every command, `CONIDIA status`
included, still cannot connect after about 30 seconds of retries. If a command fails with
`runtime_access_denied`, your sandbox blocked the connection: re-run it with escalated
permissions, and do not run `CONIDIA open` or restart Conidia. If `skills get` is unknown, explain
that updating Conidia restores the guide; use `--help` for read-only discovery and do not guess
unsupported commands.
