import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PORTS_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['ports'],
    summary: 'List the listening ports Conidia detected for a workspace',
    usage: 'conidia ports [--worktree <selector>] [--all] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'all'],
    notes: [
      'Defaults to the Conidia workspace that contains the current directory.',
      'Scans the host the workspace runs on and lists the ports Conidia tied to it, by process working directory (match=cwd) or command line (match=command).',
      '--all lists every listener found on that host, including other workspaces and processes Conidia could not tie to one. A native folder workspace needs --all, because Conidia does not tie ports to folders.',
      'url is the address the dev server printed in a Conidia terminal; it is missing when Conidia did not see one.'
    ],
    examples: [
      'conidia ports',
      'conidia ports --worktree branch:feature/login --json',
      'conidia ports --all',
      "conidia ports --json | jq -r '.result.ports[0].advertisedUrl'"
    ]
  }
]
