import { AgentFailureError } from '../../shared/agent-tools/agent-failure-copy'
import {
  AgentToolInputSchema,
  agentToolInputError,
  type AgentToolDetails,
  type AgentToolInput,
  type AgentToolSecretInput,
  type AgentToolServer
} from '../../shared/agent-tools'
import { readAgentToolsSnapshot } from './agent-tools-file'
import {
  agentToolCredentialHeaderNames,
  readAgentToolCredential,
  readAgentToolOAuth
} from './agent-tool-credentials'

export async function readAgentToolDetails(
  folder: string,
  name: string
): Promise<AgentToolDetails> {
  const { servers, version } = await readAgentToolsSnapshot(folder)
  const server = servers.find((entry) => entry.name === name)
  if (!server) {
    throw new AgentFailureError('toolGone')
  }
  return agentToolDetailsOf(folder, server, version)
}

/** `server` for the editor, its saved values masked; `folder` holds its credential. */
export function agentToolDetailsOf(
  folder: string,
  server: AgentToolServer,
  version: string
): AgentToolDetails {
  const masked = (values: Record<string, string> | undefined) =>
    Object.keys(values ?? {}).map((key) => ({ key, configured: true }))
  return {
    version,
    server:
      'url' in server
        ? {
            name: server.name,
            url: server.url,
            transport: 'http',
            headers: server.credential
              ? agentToolCredentialHeaderNames(folder, server.credential).map((key) => ({
                  key,
                  configured: true
                }))
              : masked(server.headers)
          }
        : { name: server.name, command: server.command, args: server.args, env: masked(server.env) }
  }
}

export function resolveAgentToolInput(
  input: AgentToolInput,
  previous?: AgentToolServer,
  platform: NodeJS.Platform = process.platform
): AgentToolServer {
  const result = AgentToolInputSchema.safeParse(input)
  if (!result.success) {
    throw new AgentFailureError('toolDetailsInvalid')
  }
  const draft = result.data
  const remote = 'url' in draft
  const destinationUnchanged =
    previous &&
    (remote
      ? 'url' in previous && new URL(previous.url).origin === new URL(draft.url).origin
      : 'command' in previous && previous.command === draft.command)
  const saved =
    previous &&
    (remote
      ? 'url' in previous
        ? previous.headers
        : undefined
      : 'command' in previous
        ? previous.env
        : undefined)
  const rows = remote ? draft.headers : draft.env
  const validationError = agentToolInputError(draft, platform)
  if (validationError) {
    throw new Error(validationError)
  }
  const entries = rows.map((row: AgentToolSecretInput): [string, string] => {
    let value = row.value
    if (row.keep) {
      if (!destinationUnchanged) {
        throw new AgentFailureError('toolDestinationChanged')
      }
      value = saved?.[row.key]
      if (value === undefined) {
        throw new AgentFailureError('toolSavedValueGone')
      }
    }
    if (value === undefined || (!row.keep && value === '') || (remote && /[\r\n]/.test(value))) {
      throw new AgentFailureError('toolValueMissing')
    }
    return [row.key, value]
  })
  const secrets = Object.fromEntries(entries)
  // The editor never sees a sign-in: with no headers it stays, and a new address starts a new one.
  const signIn =
    previous && 'url' in previous && entries.length === 0 ? previous.credential : undefined
  return remote
    ? {
        name: draft.name,
        url: draft.url,
        transport: 'http',
        headers: secrets,
        ...(signIn ? { credential: signIn } : {})
      }
    : { name: draft.name, command: draft.command, args: draft.args, env: secrets }
}

/**
 * A stored tool as an edit starts from: its saved values and the address they're bound to, and a
 * credential id only for Conidia's own sign-in, which the edit keeps.
 */
export function withSavedAgentToolHeaders(
  folder: string,
  server: AgentToolServer
): AgentToolServer {
  if (!('url' in server) || !server.credential) {
    return server
  }
  if (readAgentToolOAuth(folder, server.credential)) {
    // Its tokens are Conidia's own sign-in; a generic edit keeps the id and changes no values.
    return server
  }
  const { credential, ...rest } = server
  const saved = readAgentToolCredential(folder, credential)
  if (saved?.source) {
    // Its headers come from a source Conidia fills per call; a generic edit would drop them.
    throw new AgentFailureError('toolSourceManaged')
  }
  return saved ? { ...rest, url: saved.url, headers: saved.headers } : rest
}
