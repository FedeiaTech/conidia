// The startup trigger that serves a daemon start's kept grants. Light on purpose: the relay itself
// loads only when a daemon start says it keeps an agent's grants, or a chat launches.
import { mcpHostListFolder } from '../../mcp-servers/mcp-host-list-folder'
import {
  MCP_HOST_LIST_RELAY_OWNER,
  verifiedRelayFolders,
  type RelayFolders
} from './agent-tool-relay-grants'

/** Each owner's reach for a whole serve reply: only the host list has one; any other owner is gone. */
export function keptGrantOwnerFolders(): (owner: string) => RelayFolders | null {
  return (owner) =>
    owner === MCP_HOST_LIST_RELAY_OWNER ? verifiedRelayFolders({ host: mcpHostListFolder() }) : null
}

let serving: Promise<void> | null = null

/** A daemon start keeps some agent's grants: every start's front is served, once per run. */
export function serveKeptToolGrants(listed?: Iterable<{ toolGrants?: true }>): void {
  if (listed && ![...listed].some((info) => info.toolGrants)) {
    return
  }
  serving ??= import('./agent-tool-relay')
    .then(({ agentToolRelay }) => agentToolRelay.kept.serveFronts())
    .catch((error: unknown) => {
      serving = null
      console.warn('[agent-tool-relay] kept agents’ fronts could not be served', error)
    })
}
