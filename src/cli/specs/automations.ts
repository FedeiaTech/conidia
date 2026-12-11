import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { TRIGGER_REPEATS_NOTE } from './automation-trigger-hints'

const AUTOMATION_TARGET_FLAGS = [
  'repo',
  'workspace',
  'project',
  'host',
  'project-host-setup',
  'source-context',
  'workspace-mode',
  'base-branch',
  'setup'
]
const AUTOMATION_SCHEDULE_FLAGS = ['trigger', 'schedule', 'time', 'day', 'timezone']
const AUTOMATION_PRECHECK_FLAGS = ['precheck', 'precheck-timeout']
const AUTOMATION_STATE_FLAGS = [
  'enabled',
  'disabled',
  'missed-run-grace-minutes',
  'reuse-session',
  'fresh-session'
]

export const AUTOMATION_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['automations', 'list'],
    summary: 'List scheduled Conidia automations',
    usage: 'conidia automations list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['conidia automations list', 'conidia automations list --json']
  },
  {
    path: ['automations', 'show'],
    summary: 'Show one Conidia automation',
    usage: 'conidia automations show <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    examples: ['conidia automations show 2f9e...', 'conidia automations show --id 2f9e... --json']
  },
  {
    path: ['automations', 'create'],
    summary: 'Create a scheduled Conidia automation',
    usage:
      'conidia automations create --name <name> --trigger <preset|cron|rrule> --prompt <text> --provider <agent> [--setup run|skip] [--repo <selector>|--workspace <selector>|--project <id-or-name> [--host <host>]|--project-host-setup <id>] [--precheck <command>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'name',
      'prompt',
      'provider',
      'extra-agent-args',
      ...AUTOMATION_PRECHECK_FLAGS,
      ...AUTOMATION_TARGET_FLAGS,
      ...AUTOMATION_SCHEDULE_FLAGS,
      ...AUTOMATION_STATE_FLAGS
    ],
    notes: [
      '--trigger accepts a preset: hourly, daily, weekdays or weekly (--time HH:MM, default 09:00; --day 0-6 for weekly, default 1 = Monday), e.g. --trigger daily --time 08:30. Or a 5-field cron expression, e.g. --trigger "*/10 * * * *" (every 10 minutes) or "0 9 * * 1-5" (weekdays at 9:00). Or an RRULE: FREQ=HOURLY with BYMINUTE (FREQ=HOURLY;BYMINUTE=15), FREQ=DAILY with BYHOUR and BYMINUTE (FREQ=DAILY;BYHOUR=9;BYMINUTE=0), or FREQ=WEEKLY with BYDAY, BYHOUR and BYMINUTE (FREQ=WEEKLY;BYDAY=MO,WE;BYHOUR=9;BYMINUTE=0), with no RRULE: prefix, DTSTART, UNTIL or COUNT. Times are the host\'s local time unless --timezone names a zone.',
      TRIGGER_REPEATS_NOTE,
      'When --repo is omitted, the CLI uses the enclosing Conidia worktree when one can be resolved from cwd.',
      'Use --project, or --project-host-setup, to run on a specific project host setup. --project takes the project id or the display name from `conidia project list`, and --host is only needed when the project is set up on more than one host.',
      '--host takes local, ssh:<target-id>, runtime:<environment-id>, or the bare host name `conidia host list` prints for any of them.',
      'Use --source-context with a JSON TaskSourceContext when task/provider data should come from a specific host/account; pass null on edit to clear it.',
      'Use --workspace to run in an existing worktree. With --repo or a project target, the automation creates a new worktree per run; with no target, a local create runs in the current Conidia worktree unless you pass --workspace-mode new-per-run.',
      'Use --setup run|skip for repository setup on new-per-run automations. Explicit choices override the repository setup policy and need a host running current Conidia. When omitted on create, no choice is saved; current Conidia skips setup.',
      'Use --precheck to run a command only before scheduled runs; exit code 0 continues, any other exit, error, or timeout skips the run.',
      'Use --precheck-timeout <seconds> to set the time limit (default 60 seconds). Skips appear in Conidia run history and conidia automations runs --id <automation-id> as skipped_precheck.',
      'Run now in Conidia and conidia automations run intentionally bypass the precheck so you can test or override the scheduled condition.',
      'Use --reuse-session only with existing-workspace automations to submit later runs to the previous live automation session when it is still available. Use --fresh-session to disable reuse.',
      'Use --extra-agent-args="--model opus --effort high" to add arguments after the host\'s default agent Arguments on each fresh run. Only model, effort, and a few safe options are accepted (Antigravity, Claude, Codex, CodeBuddy, Copilot, Cursor, Grok, OMP, Pi); extras cannot be combined with --reuse-session. On edit, --extra-agent-args= clears them.'
    ],
    examples: [
      'conidia automations create --name "Daily review" --trigger daily --prompt "Review open changes" --provider codex',
      'conidia automations create --name "Weekday triage" --trigger "0 9 * * 1-5" --prompt "Triage issues" --provider claude --repo my-repo',
      'conidia automations create --name "PR review" --trigger hourly --precheck "gh pr list --json number -q .[0].number" --prompt "Review requested PRs" --provider codex',
      'conidia automations create --name "Docs pass" --trigger daily --prompt "Tidy the docs" --provider claude --extra-agent-args="--model opus --effort high --add-dir docs"'
    ]
  },
  {
    path: ['automations', 'edit'],
    summary: 'Edit a Conidia automation',
    usage:
      'conidia automations edit <id> [--name <name>] [--trigger <preset|cron|rrule>] [--setup run|skip] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'id',
      'name',
      'prompt',
      'provider',
      'extra-agent-args',
      ...AUTOMATION_PRECHECK_FLAGS,
      ...AUTOMATION_TARGET_FLAGS,
      ...AUTOMATION_SCHEDULE_FLAGS,
      ...AUTOMATION_STATE_FLAGS
    ],
    positionalArgs: ['id'],
    notes: [
      'Use --setup run|skip only for new-per-run automations. Omit it to preserve the saved setup choice.',
      'Omit --precheck to keep the saved precheck and its timeout; pass --precheck-timeout alone to retime the saved command, or --precheck "" to remove the precheck.',
      'Omit --base-branch to keep the saved base branch; pass --base-branch= or --base-branch "" to go back to the repository default base (--base-branch= is safer on Windows PowerShell 5.1).'
    ],
    examples: [
      'conidia automations edit 2f9e... --disabled',
      'conidia automations edit --id 2f9e... --trigger "30 * * * *" --json',
      'conidia automations edit 2f9e... --extra-agent-args='
    ]
  },
  {
    path: ['automations', 'remove'],
    aliases: [['automations', 'delete']],
    destructive: true,
    summary: 'Remove a Conidia automation and its run history',
    usage: 'conidia automations remove <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    examples: [
      'conidia automations remove 2f9e...',
      'conidia automations remove --id 2f9e... --json'
    ]
  },
  {
    path: ['automations', 'run'],
    summary: 'Run a Conidia automation now',
    usage: 'conidia automations run <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    notes: [
      'Use the full automation UUID from conidia automations list; shortened prefixes are not accepted.',
      'Like Run now in Conidia, this manually starts a run without executing the precheck; prechecks gate scheduled runs only.',
      'A queued or dispatching run has been accepted but may not have a workspace or terminal yet. Use conidia automations runs --id <automation-id> to follow its progress.'
    ],
    examples: [
      'conidia automations run 497bafa9-5a97-4f85-9e48-2b211b8f31fa',
      'conidia automations run --id 497bafa9-5a97-4f85-9e48-2b211b8f31fa --json'
    ]
  },
  {
    path: ['automations', 'cancel-run'],
    summary: 'Cancel an automation run Conidia still shows as running',
    usage: 'conidia automations cancel-run <automation-id> --run <run-id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'run'],
    positionalArgs: ['id'],
    notes: [
      'Marks a started (dispatched) run as failed so it no longer counts as running, for example one a Conidia restart left stuck. A run still starting is refused until it has started. It does not stop an agent that is still working; close its chat or terminal for that.',
      'A run that already finished is left as it is.'
    ],
    examples: ['conidia automations cancel-run 2f9e... --run 8c1d... --json']
  },
  {
    path: ['automations', 'runs'],
    summary: 'List automation run history',
    usage:
      'conidia automations runs [--id <automation-id>] [--limit <n>] [--cursor <cursor>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'limit', 'cursor'],
    notes: [
      'Without --limit or --cursor, reads the whole history in pages, so a large history from a paired server still fits in its replies.',
      'With --limit or --cursor, prints one page (newest first, at most 100 runs) and its nextCursor; pass that as --cursor for the next page.'
    ],
    examples: [
      'conidia automations runs',
      'conidia automations runs --id 2f9e... --json',
      'conidia automations runs --limit 20 --json'
    ]
  }
]
