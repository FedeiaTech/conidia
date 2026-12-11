import {
  agentToolRelay,
  MCP_HOST_LIST_RELAY_OWNER,
  relayToolUrl,
  type AgentToolRelay
} from '../agent-tools/tool-relay/agent-tool-relay'
import { relayProcessUrl } from '../agent-tools/tool-relay/agent-tool-relay-grants'
// What `conidia mcp connect` bridges an agent to, decided on the host for the session that started it.
// Only this host's own agents ask (the bridge always runs beside them).
import {
  mcpServerWorkspaceKeyOf,
  normalizeMcpAgentId,
  type McpServerConnection
} from '../../shared/mcp-servers/mcp-servers'
import { isAbsolute } from 'node:path'
import { readAgentProjectMcpServerNames } from './agent-configs/agent-mcp-config-read'
import { MCP_CONFIG_AGENTS } from './agent-configs/agent-mcp-config-locations'
import { mcpServerForLaunch } from './mcp-host-list-launch'
import { sharedMcpProcessServer } from './mcp-shared-process-servers'
import { mcpHostListFolder } from './mcp-host-list-folder'
import { McpServersError } from './mcp-servers-error'

export type McpConnectCaller = {
  id: string
  agent: string
  workspaceId: string | null
  /** The agent's folder; a server its own project files name runs from there instead. */
  cwd?: string
  callerSessionId?: string
  pairedDeviceId?: string
}

const notForCaller = (message: string): McpServersError =>
  new McpServersError('mcp_server_not_for_caller', message)

/** Where the caller's session may take servers from, and who owns its relay token. */
function callerTarget(caller: McpConnectCaller): {
  workspace: { key: string | null }
  relayOwner: string
} {
  if (caller.pairedDeviceId !== undefined) {
    throw notForCaller('Only agents on this host connect to its MCP servers.')
  }
  return {
    workspace: {
      key: caller.workspaceId === null ? null : mcpServerWorkspaceKeyOf(caller.workspaceId)
    },
    relayOwner: MCP_HOST_LIST_RELAY_OWNER
  }
}

/** Every server name the agent's own project files in `cwd` define (`.cursor/mcp.json`, `.mcp.json`, etc.). */
async function projectNamesIn(agent: string, cwd: string): Promise<Set<string>> {
  const normalized = normalizeMcpAgentId(agent)
  const configAgent = MCP_CONFIG_AGENTS.find((known) => known === normalized)
  if (!configAgent || !isAbsolute(cwd)) {
    return new Set()
  }
  return readAgentProjectMcpServerNames(configAgent, cwd)
}

export async function mcpServerConnection(
  caller: McpConnectCaller,
  deps: {
    relay?: Pick<AgentToolRelay, 'grant'> &
      Partial<Pick<AgentToolRelay, 'hostRevocationGeneration'>>
    folder?: string
  } = {}
): Promise<McpServerConnection> {
  const { workspace, relayOwner } = callerTarget(caller)
  const relay = deps.relay ?? agentToolRelay
  const hostGen = relay.hostRevocationGeneration?.(relayOwner)
  const folder = deps.folder ?? mcpHostListFolder()
  const server = await mcpServerForLaunch(caller.id, caller.agent, workspace, folder)
  if (
    !server ||
    (caller.cwd && (await projectNamesIn(caller.agent, caller.cwd)).has(server.name))
  ) {
    return { on: false }
  }
  const viaRelay = async (address: (origin: string) => string) => {
    // Re-check owner, opt-in, and revocation generation right before granting so a delete or disable wins.
    const latest = callerTarget(caller)
    if (
      latest.relayOwner !== relayOwner ||
      (hostGen !== undefined && relay.hostRevocationGeneration?.(latest.relayOwner) !== hostGen)
    ) {
      throw notForCaller('This host’s MCP servers are no longer available.')
    }
    const { origin, token } = await relay.grant(
      latest.relayOwner,
      {
        host: folder
      },
      hostGen === undefined ? {} : { hostRevocationGeneration: hostGen }
    )
    return {
      on: true as const,
      url: address(origin),
      headers: { authorization: `Bearer ${token}` }
    }
  }
  if (!('url' in server)) {
    // A command Conidia runs once for every agent is reached through the relay, as chats reach it.
    return (await sharedMcpProcessServer(caller.id, folder))?.name === server.name
      ? viaRelay((origin) => relayProcessUrl(origin, caller.id))
      : { on: true, command: server.command, args: server.args, env: server.env ?? {} }
  }
  if (!server.credential) {
    // Header values live in the credential store; one still in the file was never moved, so it
    // never launches (as SessionMcpTools refuses it).
    return Object.keys(server.headers ?? {}).length > 0
      ? { on: false }
      : { on: true, url: server.url, headers: {} }
  }
  const { credential } = server
  return viaRelay((origin) => relayToolUrl(origin, 'host', credential))
}
