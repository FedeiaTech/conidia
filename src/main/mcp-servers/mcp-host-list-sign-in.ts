import { readAgentToolCredentialsReader } from '../agent-tools/agent-tool-credentials-async'
import { onAgentToolSignInChanged } from '../agent-tools/agent-tool-sign-in-changed'
import type { AgentToolOAuthKey } from '../agent-tools/tool-oauth/agent-tool-oauth'
import { adoptLostAgentToolSignIn } from '../agent-tools/tool-oauth/agent-tool-lost-login'
import { signOutAgentTool } from '../agent-tools/tool-oauth/agent-tool-oauth-revoke'
// Conidia's own sign-in to a server in the host's list: which one it has, signing out of it, and
// telling clients when one changes outside an mcpServers.* call.
import { resolve } from 'node:path'
import type { McpServer } from '../../shared/mcp-servers/mcp-servers'
import { agentToolSignInUnreadable } from '../../shared/agent-tool-sign-in'
import { entryById, storedView } from './mcp-host-list'
import { mcpHostListFolder } from './mcp-host-list-folder'
import { McpServersError } from './mcp-servers-error'

export const noSignIn = (): McpServersError =>
  new McpServersError('mcp_server_no_sign_in', 'Conidia doesn’t sign in to this server.')

/**
 * The server's sign-in, when Conidia signs in to it. `starting`: a new sign-in starts on it, so a saved
 * entry that doesn't open here (a reset keychain) is replaced with a signed-out sign-in, but only
 * when the address asks for one: a key server keeps its entry for Edit. Throws
 * `AgentToolSignInError` when the address can't be signed in to.
 */
export async function mcpServerSignInKey(
  id: string,
  folder = mcpHostListFolder(),
  starting?: { signal?: AbortSignal }
): Promise<AgentToolOAuthKey | null> {
  const { server } = await entryById(folder, id)
  const credentialId = 'url' in server ? server.credential : undefined
  if (!('url' in server) || !credentialId) {
    return null
  }
  const key = { folder, credentialId }
  const stored = await readAgentToolCredentialsReader(folder)
  if (stored.oauth(credentialId)) {
    return key
  }
  if (!starting || !stored.unreadable(credentialId)) {
    return null
  }
  const replaced = await adoptLostAgentToolSignIn(
    folder,
    credentialId,
    server.url,
    'unreadable',
    starting.signal
  )
  // Not replaced: it opens again, or went, since it was read; the next press reads it afresh.
  return replaced ? key : null
}

/** Signs Conidia out of the server: its tokens are revoked, and its row reads signed out, ready to sign in again. */
export async function signOutMcpServer(
  id: string,
  folder = mcpHostListFolder()
): Promise<McpServer> {
  const before = await storedView(folder, id)
  const key = await mcpServerSignInKey(id, folder)
  if (key && (before.signIn?.state === 'signed-in' || before.signIn?.state === 'lost')) {
    await signOutAgentTool(key)
    return storedView(folder, id)
  }
  // One whose saved entry doesn't open here has no sign-in to end; an older phone still offers it.
  if (!key && !agentToolSignInUnreadable(before.signIn)) {
    throw noSignIn()
  }
  return before
}

/** Calls `changed` when a sign-in in the host's list changes what its row shows. */
export function onMcpHostListSignInChanged(changed: () => void): () => void {
  return onAgentToolSignInChanged((folder) => {
    if (folder === resolve(mcpHostListFolder())) {
      changed()
    }
  })
}
