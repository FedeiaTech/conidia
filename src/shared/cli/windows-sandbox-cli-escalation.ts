/** Codex's Windows sandbox account cannot read Conidia's install, so its shell cannot find or run the CLI.
 *  `laterCommand` names the command the agent most needs to keep working, such as worker_done. */
export function windowsSandboxCliEscalationRule(cli: string, laterCommand: string): string {
  return `On Windows, if a sandboxed shell reports \`${cli}\` as not recognized or access denied before Conidia itself runs, the sandbox cannot read Conidia's install: re-run that command, and later \`${cli}\` commands including ${laterCommand}, with escalated permissions.`
}
