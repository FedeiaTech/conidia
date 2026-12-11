import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'

export type AgentToolsFolder = {
  /** The relay grant's owner: the agent, or the host list's reserved owner. */
  ownerId: string
  folder: string
  /** Claude: a folder of Conidia's own where the CLI keeps the agent's servers to sign them in. */
  signInFolder: string
  /** The home folders of this host's other agents on the same agent, which may share a sign-in. */
  otherOwnerFolders: readonly string[]
  /** The agent takes the host's MCP list too, so its token keeps reaching it; absent for the list's own. */
  hostMcpServers?: boolean
  /** Host-MCP revocation generation captured alongside `hostMcpServers` so a disable wins over awaits. */
  hostRevocationGeneration?: number
}

/** The agent CLI a Claude Code or Codex agent's turns run, as the host would launch it now. */
export type AgentToolsCli = AgentToolsFolder & {
  agent: 'claude' | 'codex'
  command: string
  prefixArgs: string[]
  env: Record<string, string>
  /** Claude: its config dir when not the default; Codex: its CODEX_HOME. */
  accountHome: string | null
}

/** An agent's tools on this host. Only Claude Code and Codex have a CLI Conidia checks and signs them in
 *  through; another agent's tools are its folder's file, delivered at launch. */
export type AgentToolsHome =
  | AgentToolsCli
  | (AgentToolsFolder & { agent: Exclude<TuiAgent, AgentToolsCli['agent']> })

export const hasAgentToolsCli = (home: AgentToolsHome): home is AgentToolsCli =>
  home.agent === 'claude' || home.agent === 'codex'
