import { requireLegacyAgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { AgentToolsFolder, AgentToolsHome } from '../../../agent-tools/agent-tools-host'
import { claudeConfigDirEnvPatch } from '../../../claude/structured/launch/claude-config-dir-pin'
import { structuredAgentHostLaunchSources } from '../../agent-session/launch/structured-agent-launch-support'
import { structuredAgentRuntimeMetadata } from '../../agent-session/installation/structured-agent-runtime-metadata'
import type { ConidiaRuntimeService } from '../../conidia-runtime'
import { InvalidArgumentError } from '../core'

/** A tools folder with the agent CLI and account a new chat runs for Claude Code and Codex. */
export async function toolsHomeFor(
  runtime: ConidiaRuntimeService,
  agent: TuiAgent,
  folder: AgentToolsFolder
): Promise<AgentToolsHome> {
  if (agent !== 'claude' && agent !== 'codex') {
    return { ...folder, agent }
  }
  const release = new AbortController()
  try {
    const sources = await structuredAgentHostLaunchSources(agent, runtime, release.signal)
    const program = structuredAgentRuntimeMetadata(agent)?.chatProgram
    if (!program) {
      throw new InvalidArgumentError(`${agent} isn't available on this computer.`)
    }
    const { command, prefixArgs, env } = await program.resolve(sources.env, sources.commandSettings)
    const home = requireLegacyAgentSessionAccountHome(sources.accountHome).path
    // As a chat's launch pins it: only a non-default home; the CLI then reads the config dir its env names.
    const cliEnv = agent === 'claude' ? { ...env, ...claudeConfigDirEnvPatch(home, { env }) } : env
    return {
      ...folder,
      agent,
      command,
      prefixArgs: [...prefixArgs],
      env: cliEnv,
      accountHome: agent === 'claude' ? cliEnv.CLAUDE_CONFIG_DIR?.trim() || null : home
    }
  } finally {
    release.abort()
  }
}
