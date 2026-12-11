// Which of an agent's tools Conidia signs in to: a new address is sorted by what it answers, and a tool
// that has Conidia's sign-in is found by name for Connect and its status.
import { hostname } from 'node:os'
import type { AgentOwnTool, AgentToolServer } from '../../../shared/agent-tools'
import {
  agentToolSignInFailureWords,
  type AgentToolSignInFailure,
  type AgentToolSignInProgress
} from '../../../shared/agent-tool-sign-in'
import { newAgentToolCredentialId } from '../agent-tool-credentials'
import { readAgentToolCredentialsReader } from '../agent-tool-credentials-async'
import {
  agentOwnTool,
  readAgentToolServers,
  type AgentToolNewCredential
} from '../agent-tools-file'
import { addAgentTool, type AgentToolsHome } from '../agent-tools-host'
import type { RpcCallerIdentity } from '../../runtime/rpc/callers/rpc-caller-identity'
import { discoverAgentToolAuth } from './agent-tool-oauth-discovery'
import { adoptLostAgentToolSignIn, lostAgentToolLogin } from './agent-tool-lost-login'
import { AgentToolSignInError, discoveryOptions, type AgentToolOAuthKey } from './agent-tool-oauth'
import { agentToolSignInProgress, connectAgentToolSignIn } from './agent-tool-sign-in-flows'

/**
 * A new tool as it should be added: an address that needs a sign-in gets a credential id Conidia signs
 * in under (`signIn`, the credential to add with it). One with saved values, or that answers without a sign-in, is added as given.
 * Throws, in the host's words, when the address can't be used.
 */
export async function classifyAddedAgentTool(
  server: AgentToolServer,
  signal?: AbortSignal
): Promise<{ server: AgentToolServer; signIn?: ReadonlyMap<string, AgentToolNewCredential> }> {
  const sorted = await sortAddedAgentTool(server, signal)
  if ('failure' in sorted) {
    throw new Error(agentToolSignInMessage(sorted.failure))
  }
  return sorted
}

/** As `classifyAddedAgentTool`, answering why an address can't be used instead of throwing. */
export async function sortAddedAgentTool(
  server: AgentToolServer,
  signal?: AbortSignal
): Promise<
  | { server: AgentToolServer; signIn?: ReadonlyMap<string, AgentToolNewCredential> }
  | { failure: 'unsupported' | 'unavailable' }
> {
  if (!('url' in server) || server.credential || Object.keys(server.headers ?? {}).length > 0) {
    return { server }
  }
  const need = await discoverAgentToolAuth(server.url, discoveryOptions(signal))
  if (need.kind === 'none') {
    return { server }
  }
  if (need.kind === 'oauth') {
    const id = newAgentToolCredentialId()
    // The tools file and the signed-out sign-in are written in one transaction.
    return {
      server: { ...server, credential: id },
      signIn: new Map([[id, { url: server.url, signIn: true }]])
    }
  }
  return { failure: need.kind }
}

/** Adds `given` to the agent, as Conidia's own sign-in tool when its address needs a sign-in. */
export async function addSortedAgentTool(
  cli: AgentToolsHome,
  given: AgentToolServer,
  signal?: AbortSignal
): Promise<AgentOwnTool> {
  const { server, signIn } = await classifyAddedAgentTool(given, signal)
  await addAgentTool(cli, server, signIn)
  return agentOwnTool(server, cli.folder)
}

/**
 * The tool's sign-in, when Conidia signs in to it; null for any other tool. `starting`: a new sign-in
 * starts on it, so a lost saved login (see agent-tool-lost-login) becomes a signed-out sign-in when
 * its server offers one. Throws `AgentToolSignInError` when it doesn't.
 */
export async function ownedSignInKey(
  folder: string,
  name: string,
  starting?: { signal?: AbortSignal }
): Promise<AgentToolOAuthKey | null> {
  const server = (await readAgentToolServers(folder)).find((entry) => entry.name === name)
  if (!server || !('url' in server) || !server.credential) {
    return null
  }
  const key = { folder, credentialId: server.credential }
  const reader = await readAgentToolCredentialsReader(folder)
  if (reader.oauth(server.credential)) {
    return key
  }
  const lost = starting ? lostAgentToolLogin(reader, server) : null
  if (!lost) {
    return null
  }
  const adopted = await adoptLostAgentToolSignIn(
    folder,
    server.credential,
    server.url,
    lost,
    starting?.signal
  )
  return adopted ? key : null
}

/** The host's words for a failure, for the CLI and any client that shows the host's message. */
export function agentToolSignInMessage(code: AgentToolSignInFailure): string {
  return agentToolSignInFailureWords(code, hostname())
}

/** What a Conidia from before `agents.tools.signIn.*` is told for a tool Conidia signs in to: no CLI sign-in instead. */
export const AGENT_TOOL_SIGN_IN_NEEDS_UPDATE =
  'Update Conidia on this device to sign in to this app.'

/**
 * Connect for a tool Conidia signs in to; null for any other tool. The browser opens on this computer,
 * so only a caller here (its desktop window or CLI) can use it; another device signs in through
 * `agents.tools.signIn.*`, so one calling this is an older Conidia.
 */
export async function connectOwnedAgentTool(
  folder: string,
  name: string,
  { caller, signal }: { caller?: RpcCallerIdentity; signal?: AbortSignal }
): Promise<{ attemptId: string; authorizationOrigin: string } | null> {
  try {
    const key = await ownedSignInKey(folder, name, { signal })
    if (!key) {
      return null
    }
    if (caller?.kind !== 'local-cli' && caller?.kind !== 'desktop') {
      throw new Error(AGENT_TOOL_SIGN_IN_NEEDS_UPDATE)
    }
    return await connectAgentToolSignIn(key)
  } catch (error) {
    throw error instanceof AgentToolSignInError
      ? new Error(agentToolSignInMessage(error.code))
      : error
  }
}

// The legacy watch's words for a Connect Conidia runs itself, so either kind of tool reads the same.
const LEGACY_STATUS = { idle: 'none', waiting: 'pending', done: 'done', failed: 'failed' } as const

/** How a tool Conidia signs in to stands, in the legacy words and in full; null for any other tool. */
export async function ownedAgentToolSignInStatus(
  folder: string,
  name: string
): Promise<{ status: string; progress: AgentToolSignInProgress } | null> {
  const key = await ownedSignInKey(folder, name)
  if (!key) {
    return null
  }
  const progress = agentToolSignInProgress(key)
  return { status: LEGACY_STATUS[progress.state], progress }
}
