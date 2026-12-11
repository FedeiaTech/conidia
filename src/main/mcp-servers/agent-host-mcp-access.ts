// An agent's reach to its host's MCP list, kept apart from the list's reader so the agents' own tool
// checks can ask without loading it.
import { mcpHostListFolder } from './mcp-host-list-folder'
import type { SessionHostMcpServers } from './session-mcp-tools'

/**
 * The host list an agent's token may reach while it opts in, with none of its
 * servers: Conidia's own checks of the agent's tools grant its token again and must keep that access.
 */
export function agentHostMcpAccess(
  hostMcpServers: boolean,
  folder?: string
): SessionHostMcpServers | undefined {
  return hostMcpServers ? { folder: folder ?? mcpHostListFolder(), servers: [] } : undefined
}
