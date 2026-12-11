// The agent tools file as read: its servers, and the version an editor's stale check and a launch's
// revision compare, counted from the credential store as read only when first asked for.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { AgentToolServerSchema, type AgentToolServer } from '../../shared/agent-tools'
import { agentToolCredentialFingerprints } from './agent-tool-credentials'
import { agentToolEntryExtras, type AgentToolEntry } from './agent-tool-entry-extras'
import { agentToolsPath } from './agent-tools-path'

const AgentToolsFile = lazyZodSchema(() =>
  z.looseObject({ servers: z.array(z.record(z.string(), z.unknown())) })
)

export type AgentToolsSnapshot = {
  text: string | null
  file: z.infer<typeof AgentToolsFile>
  servers: AgentToolServer[]
  version: string
  /** Each credential the servers name, by id, as `version` counts it (`agentToolCredentialFingerprints`). */
  credentials: ReadonlyMap<string, unknown>
}

export async function readRawAgentToolsSnapshot(folder: string): Promise<AgentToolsSnapshot> {
  let text: string | null
  try {
    text = await readFile(agentToolsPath(folder), 'utf8')
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error
    }
    text = null
  }
  const parsed = AgentToolsFile.safeParse(
    text === null
      ? { servers: [] }
      : (() => {
          try {
            return JSON.parse(text)
          } catch {
            return null
          }
        })()
  )
  if (
    !parsed.success ||
    parsed.data.servers.some((server) => !AgentToolServerSchema.safeParse(server).success) ||
    new Set(parsed.data.servers.map((server) => server.name)).size !== parsed.data.servers.length
  ) {
    throw new Error('The agent tools file is invalid. Repair it before editing tools.')
  }
  const servers = parsed.data.servers.map((server) => AgentToolServerSchema.parse(server))
  // Of the store as read now, opened only when asked: a switch or a list never needs them.
  const credentials = agentToolCredentialFingerprints(folder, credentialsOf(servers))
  let version: string | undefined
  return {
    text,
    file: parsed.data,
    servers,
    // A header-only edit keeps the file and its credential id, so the saved values count too.
    get version() {
      return (version ??= createHash('sha256')
        .update(text ?? '')
        .update(JSON.stringify([...credentials()]))
        .digest('hex'))
    },
    get credentials() {
      return credentials()
    }
  }
}

export const hasInlineHeaders = (server: AgentToolServer): boolean =>
  'url' in server && Object.keys(server.headers ?? {}).length > 0

export const credentialsOf = (servers: readonly AgentToolServer[]): Set<string> =>
  new Set(
    servers.flatMap((server) => ('url' in server && server.credential ? [server.credential] : []))
  )

/** Each server with its extra keys; `file.servers` and `servers` list the same entries in order. */
export const agentToolEntries = (snapshot: AgentToolsSnapshot): AgentToolEntry[] =>
  snapshot.servers.map((server, i) => ({
    server,
    extras: agentToolEntryExtras(snapshot.file.servers[i])
  }))
