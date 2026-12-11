import type { CommandSpec } from '../discovery/command-spec'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

export const AGENT_HOOK_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['agent', 'hooks', 'prepare-codex'],
    summary: "Prepare a WSL pane's Conidia-managed Codex home before a shell launch",
    usage: 'conidia agent hooks prepare-codex',
    allowedFlags: [...LOCAL_COMMAND_FLAGS]
  },
  {
    path: ['agent', 'hooks', 'status'],
    summary: 'Show whether Conidia-managed agent status hooks are enabled',
    usage: 'conidia agent hooks status [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['conidia agent hooks status', 'conidia agent hooks status --json']
  },
  {
    path: ['agent', 'hooks', 'off'],
    summary: 'Disable Conidia-managed agent status hooks and remove local hook entries',
    usage: 'conidia agent hooks off [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['conidia agent hooks off']
  },
  {
    path: ['agent', 'hooks', 'on'],
    summary: 'Enable Conidia-managed agent status hooks',
    usage: 'conidia agent hooks on [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['conidia agent hooks on']
  },
  {
    path: ['agent', 'hooks', 'question'],
    // Never listed: the question's own output names the answer command, so help stays as it was.
    hidden: true,
    summary: 'Show the hook install question for an agent, if Conidia has one to ask',
    usage: 'conidia agent hooks question --agent <id> [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'agent'],
    notes: [
      'At a terminal the question is asked there and no answer means Not now. Otherwise, and with --json, the question is printed with the command for each choice so an agent can ask its user.'
    ],
    examples: ['conidia agent hooks question --agent claude --json']
  },
  {
    path: ['agent', 'hooks', 'answer'],
    hidden: true,
    summary: "Record the user's answer to the hook install question",
    usage:
      'conidia agent hooks answer --agent <id> --choice install|install-all|not-now|dont-ask-again [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'agent', 'choice'],
    notes: ['Run only with the choice the user gave; never choose for them.'],
    examples: ['conidia agent hooks answer --agent claude --choice install']
  }
]
