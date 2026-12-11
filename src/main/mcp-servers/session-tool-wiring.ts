import { BoundedMap } from '../../shared/collections/bounded-map'
import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import { sessionHostMcpDelivered } from './session-host-mcp-delivery'
import {
  sessionHostMcpChanges,
  sessionLaunchToolsChanged,
  sessionLaunchToolsOutdated,
  sessionMcpLaunchTools,
  type HostLaunchedTools
} from './session-mcp-launch'
import type { SessionMcpTools } from './session-mcp-tools'

/** The structured chat host's MCP wiring: the servers each session launches with, and whether the
 *  host list has changed under a running one. */
export function sessionToolWiring() {
  const launchedTools = new BoundedMap<string, HostLaunchedTools>({ maxEntries: 2_000 })
  return {
    resolveSessionToolServers: async (
      record: AgentSessionRecord,
      launchDirectory: string,
      relays: boolean,
      spawnToken?: string
    ): Promise<SessionMcpTools> => {
      const { tools, launched } = await sessionMcpLaunchTools(record, launchDirectory, {
        relays,
        ...(spawnToken ? { spawnToken } : {})
      })
      if (launched) {
        launchedTools.set(record.sessionId, launched)
      } else {
        launchedTools.delete(record.sessionId)
      }
      return tools
    },
    launchTools: {
      changed: async (sessionId: string): Promise<boolean> => {
        const launched = launchedTools.get(sessionId)
        return (
          launched !== undefined &&
          (await sessionLaunchToolsChanged(launched, sessionHostMcpDelivered(sessionId)))
        )
      },
      outdated: (sessionId: string): boolean => {
        const launched = launchedTools.get(sessionId)
        return launched !== undefined && sessionLaunchToolsOutdated(launched)
      },
      hostChanges: async (sessionId: string) => {
        const launched = launchedTools.get(sessionId)
        return launched
          ? sessionHostMcpChanges(launched, sessionHostMcpDelivered(sessionId))
          : new Map<string, 'removed' | 'changed'>()
      }
    }
  }
}
