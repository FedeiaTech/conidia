// An agent's tools as its agent CLI gets them for Conidia's own checks and sign-ins, and the words an agent
// session hears when its tools are off. The launch shape itself is `SessionMcpTools`.
import type { AgentToolProblem, AgentToolServer } from '../../shared/agent-tools'
import type { AgentToolsCli } from './agent-tools-host'
import { agentToolRelay, MCP_HOST_LIST_RELAY_OWNER } from './tool-relay/agent-tool-relay'
import { SessionMcpTools, withSessionMcpToolsEnv } from '../mcp-servers/session-mcp-tools'
import { agentHostMcpAccess } from '../mcp-servers/agent-host-mcp-access'
import { sharedMcpProcessIds } from '../mcp-servers/mcp-shared-process-servers'

/** The agent's servers as its CLI gets them for a turn, and the CLI with the env that goes with them. */
export async function cliWithLaunchTools(
  cli: AgentToolsCli,
  servers: readonly AgentToolServer[]
): Promise<{ cli: AgentToolsCli; tools: SessionMcpTools }> {
  // The host list's checks run its servers as a non-agent session gets them, under the host's token.
  const tools =
    cli.ownerId === MCP_HOST_LIST_RELAY_OWNER
      ? await SessionMcpTools.for(
          agentToolRelay,
          { owner: null, agent: cli.agent },
          // A shared server is checked through its one process, as sessions reach it.
          {
            host: {
              folder: cli.folder,
              servers,
              sharedProcesses: await sharedMcpProcessIds(cli.folder)
            }
          }
        )
      : await SessionMcpTools.for(
          agentToolRelay,
          {
            owner: { ownerId: cli.ownerId, folder: cli.folder },
            agent: cli.agent,
            hostRevocationGeneration:
              cli.hostRevocationGeneration ?? agentToolRelay.hostRevocationGeneration(cli.ownerId)
          },
          // The agent's token is its running chats' too: a check keeps their reach to the host list.
          { own: servers, host: agentHostMcpAccess(cli.hostMcpServers === true) }
        )
  return { cli: { ...cli, env: withSessionMcpToolsEnv(cli.env, tools) }, tools }
}

/** A relayed tool's server that refused its saved values says so on the row. */
export function withRelayProblems(
  cli: AgentToolsCli,
  servers: readonly AgentToolServer[],
  problems: Record<string, AgentToolProblem>
): Record<string, AgentToolProblem> {
  const out = { ...problems }
  for (const server of servers) {
    const detail =
      'url' in server && server.credential
        ? agentToolRelay.lastProblem(cli.folder, server.credential)
        : null
    if (detail && out[server.name]) {
      out[server.name] = { kind: 'failed', detail }
    }
  }
  return out
}

/** An agent session's note that its own tools are off and `why`, so it doesn't claim or try them. */
export function agentToolsOffInstruction(why: string): string {
  return `Your own tools (MCP servers) are off in this session: ${why}. Don't say you have them or try to use them.`
}
