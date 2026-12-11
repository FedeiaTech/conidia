import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const REFERENCE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['reference', 'list'],
    summary: 'List the reviews and issues attached to a workspace',
    usage: 'conidia reference list --worktree <selector> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree']
  },
  {
    path: ['reference', 'add'],
    summary: 'Attach reviews or issues to a workspace',
    usage:
      'conidia reference add <url-or-jira-key>... --worktree <selector> [--reference-site <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'url', 'reference-site'],
    positionalArgs: ['url'],
    variadicPositional: true,
    repeatableFlags: ['url'],
    notes: [
      'Bare keys resolve Jira issues on the selected execution-host Jira site; use --reference-site to choose one explicitly. Other providers require full URLs.',
      'Existing links are unchanged; all inputs are validated and Jira keys resolved before writing. Full URLs do not require Jira lookup.'
    ],
    examples: [
      'conidia reference add https://github.com/acme/api/pull/5123 https://linear.app/acme/issue/ENG-1234 --worktree name:api',
      'conidia reference add ENG-123 --reference-site <id> --worktree name:api'
    ]
  },
  {
    path: ['reference', 'remove'],
    aliases: [['reference', 'rm']],
    summary: 'Detach reviews or issues from a workspace',
    usage: 'conidia reference remove [<url>...] [--key <key>...] --worktree <selector> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'url', 'key'],
    positionalArgs: ['url'],
    variadicPositional: true,
    repeatableFlags: ['url', 'key'],
    notes: [
      'Use full URLs, or opaque --key values from reference list for older links without URLs.',
      'Removing an absent link succeeds without changing the workspace.'
    ]
  },
  {
    path: ['reference', 'find'],
    summary: 'Find workspaces and agents associated with a review or issue',
    usage:
      'conidia reference find <url-or-issue-key> [--worktree <selector>|--repo <selector>] [--include-archived] [--limit <n>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'query', 'worktree', 'repo', 'include-archived', 'limit'],
    positionalArgs: ['query'],
    notes: [
      'Reads stored references only. Use conidia search to search agent conversations.',
      'Issue keys search every matching source. Bare numbers and custom shorthand are unsupported.',
      'Returns up to 50 workspaces by default; truncated is true when more match.',
      'linked means recorded evidence associates that agent with the reference; workspace membership alone does not establish ownership.'
    ],
    examples: ['conidia reference find ENG-1234 --json']
  }
]
