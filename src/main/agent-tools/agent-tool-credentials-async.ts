// Async reads and OAuth commits for an agent's sealed tool credentials, off the main event loop.
import { readFile, rm } from 'node:fs/promises'
import { AgentFailureError } from '../../shared/agent-tools/agent-failure-copy'
import type { AgentToolServer } from '../../shared/agent-tools'
import { inCredentialFileOrder, stageCredentialFile } from '../credentials/credential-file-io'
import { announceAgentToolCredentialsEnded } from './agent-tool-credential-ended'
import {
  type Entry,
  parseStoredFile,
  refuseUnsealedSecrets,
  sealEntry,
  serializeStoredFile,
  type Stored,
  type StoredFile
} from './agent-tool-credential-envelope'
import {
  agentToolCredentialsPath,
  agentToolCredentialsTransaction,
  type AgentToolCredential,
  type AgentToolCredentialsReader,
  type AgentToolOAuthEntry,
  type AgentToolOAuthRecord
} from './agent-tool-credentials'
import { announceIfShownChanged } from './agent-tool-sign-in-changed'
import { AgentToolOAuthRecordSchema } from './tool-oauth/agent-tool-oauth-record'

async function readFileTextAsync(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}

const entryOf = (stored: Stored, id: string): Entry | null =>
  Object.hasOwn(stored, id) ? stored[id]!.entry : null

function credentialOf(entry: Entry | null): AgentToolCredential | null {
  if (!entry || entry.kind === 'oauth') {
    return null
  }
  return {
    url: entry.url,
    ...(entry.kind === 'source' ? { source: entry.source } : {}),
    headers: { ...entry.headers }
  }
}

function oauthOf(entry: Entry | null): AgentToolOAuthEntry | null {
  if (entry?.kind !== 'oauth') {
    return null
  }
  const record = AgentToolOAuthRecordSchema.safeParse(entry.record)
  return {
    url: entry.url,
    grant: entry.grant,
    revision: entry.revision,
    record: record.success ? record.data : { resource: entry.url }
  }
}

function readerFor(stored: Stored): AgentToolCredentialsReader {
  const entry = (id: string) => entryOf(stored, id)
  return {
    credential: (id) => credentialOf(entry(id)),
    oauth: (id) => oauthOf(entry(id)),
    unreadable: (id) => Object.hasOwn(stored, id) && entry(id) === null,
    has: (id) => Object.hasOwn(stored, id)
  }
}

const EMPTY_READER: AgentToolCredentialsReader = readerFor({})

/**
 * Async `agentToolCredentialsReader`: reads the store off the event loop; entries still open lazily.
 * When `servers` is passed and none names a credential, reads nothing.
 */
export async function readAgentToolCredentialsReader(
  folder: string,
  servers?: readonly AgentToolServer[]
): Promise<AgentToolCredentialsReader> {
  if (servers && !servers.some((server) => 'url' in server && server.credential)) {
    return EMPTY_READER
  }
  const text = await readFileTextAsync(agentToolCredentialsPath(folder))
  return readerFor(parseStoredFile(folder, text).stored)
}

function publishAsync(folder: string, expected: string | null, next: StoredFile): Promise<boolean> {
  const path = agentToolCredentialsPath(folder)
  const serialized = serializeStoredFile(next)
  return inCredentialFileOrder(path, async () => {
    const unchanged = async () => (await readFileTextAsync(path)) === expected
    if (serialized === null) {
      if (!(await unchanged())) {
        return false
      }
      await rm(path, { force: true })
      return true
    }
    let published = false
    await stageCredentialFile(path, serialized, {
      durable: true,
      createDirectory: true,
      shouldPublish: async () => (published = await unchanged())
    })
    return published
  })
}

/** Async `commitAgentToolOAuth`: reads and publishes off the event loop inside the folder's transaction. */
export async function commitAgentToolOAuthAsync(
  folder: string,
  id: string,
  change: (
    current: AgentToolOAuthEntry | null
  ) => { url: string; grant: number; record: AgentToolOAuthRecord } | null | undefined,
  {
    statusOnly = false,
    replaceUnreadable = false
  }: { statusOnly?: boolean; replaceUnreadable?: boolean } = {}
): Promise<AgentToolOAuthEntry | null | undefined> {
  const text = await readFileTextAsync(agentToolCredentialsPath(folder))
  const file = parseStoredFile(folder, text)
  const stored = file.stored
  const existing = entryOf(stored, id)
  if (Object.hasOwn(file.unparsedEnvelopes, id)) {
    return undefined
  }
  const unreadable = existing === null && Object.hasOwn(stored, id)
  // Only an entry stored under `id` that doesn't open here (a reset keychain) is replaced.
  if (replaceUnreadable ? !unreadable : unreadable) {
    return undefined
  }
  if (existing && existing.kind !== 'oauth') {
    throw new AgentFailureError('toolSignInManaged')
  }
  const current = oauthOf(existing)
  const next = change(current)
  if (next === undefined) {
    return undefined
  }
  const revision = (current?.revision ?? 0) + (statusOnly && current ? 0 : 1)
  if (next === null) {
    if (!Object.hasOwn(stored, id)) {
      return undefined
    }
    delete stored[id]
  } else {
    const record = AgentToolOAuthRecordSchema.parse(next.record)
    refuseUnsealedSecrets(Boolean(record.tokens || record.client?.client_secret))
    stored[id] = sealEntry(folder, id, {
      kind: 'oauth',
      url: next.url,
      grant: next.grant,
      revision,
      record
    })
  }
  if (!(await publishAsync(folder, text, file))) {
    return undefined
  }
  if (current && (next === null || next.grant !== current.grant || next.url !== current.url)) {
    announceAgentToolCredentialsEnded(folder, [id])
  }
  announceIfShownChanged(folder, current, next)
  return next === null ? null : { ...next, revision }
}

/** Async `forgetAgentToolCredentials`, serialized in the folder's transaction and file order. */
export function forgetAgentToolCredentialsAsync(folder: string): Promise<AgentToolOAuthEntry[]> {
  return agentToolCredentialsTransaction(folder, () => {
    const path = agentToolCredentialsPath(folder)
    return inCredentialFileOrder(path, async () => {
      let ids: string[] = []
      let entries: AgentToolOAuthEntry[] = []
      try {
        const stored = parseStoredFile(folder, await readFileTextAsync(path)).stored
        ids = Object.keys(stored)
        entries = Object.values(stored).flatMap((slot) => {
          const read = oauthOf(slot.entry)
          return read ? [read] : []
        })
      } catch {
        // An unreadable file still goes; there's nothing in it to revoke.
      }
      await rm(path, { force: true })
      announceAgentToolCredentialsEnded(folder, ids)
      return entries
    })
  })
}
