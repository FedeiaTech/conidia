import type { Options as ClaudeAgentSdkOptions } from '@anthropic-ai/claude-agent-sdk'
import { claudeLaunchServers } from '../../../agent-tools/agent-tools-claude'
import type { SessionMcpTools } from '../../../mcp-servers/session-mcp-tools'

/** The host's MCP servers, unless managed settings refuse `--mcp-config` (Claude then starts without them). */
export function claudeMcpLaunchOptions(
  tools: SessionMcpTools,
  refused: { mcpConfig: boolean }
): Pick<ClaudeAgentSdkOptions, 'mcpServers' | 'mcpServersDelivery'> {
  return tools.servers.length > 0 && !refused.mcpConfig
    ? { mcpServers: claudeLaunchServers(tools), mcpServersDelivery: 'argv' as const }
    : {}
}
