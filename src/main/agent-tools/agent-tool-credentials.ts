// An agent's tool credentials: each HTTP tool's real address with its saved headers, a source Conidia fills
// per call, or Conidia's own sign-in to the app. Each entry is sealed whole on the host, bound to its agent
// folder and id, so the agent's agent only ever gets Conidia's relay address and its own token.
import { AgentFailureError } from '../../shared/agent-tools/agent-failure-copy'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { writeSecureFile } from '../../shared/secure-storage/secure-file'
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
import { announceIfShownChanged } from './agent-tool-sign-in-changed'
import {
  AgentToolOAuthRecordSchema,
  type AgentToolOAuthRecord
} from './tool-oauth/agent-tool-oauth-record'

export type { AgentToolOAuthRecord }

/** Where the headers come from: saved values, or a source Conidia fills per request (a hub's key). */
export type AgentToolCredential = {
  url: string
  headers: Record<string, string>
  source?: string
}

/**
 * Conidia's own sign-in to an app. `grant` names the sign-in: it changes when the account is replaced or
 * signed out, never when a token is refreshed. `revision` changes on every commit, tokens included.
 */
export type AgentToolOAuthEntry = {
  url: string
  grant: number
  revision: number
  record: AgentToolOAuthRecord
}

let rootOverride: string | null = null

/** Tests point the store at a temporary folder. */
export function useAgentToolCredentialsRoot(root: string | null): void {
  rootOverride = root
}

const credentialsRoot = (): string =>
  rootOverride ?? join(homedir(), '.conidia', 'agent-tool-credentials')

export const agentToolCredentialsPath = (folder: string): string =>
  join(
    credentialsRoot(),
    `${createHash('sha256').update(resolve(folder)).digest('hex').slice(0, 32)}.json`
  )

export const newAgentToolCredentialId = (): string => randomBytes(12).toString('base64url')

function readFileText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}

const readSealed = (folder: string): Stored =>
  parseStoredFile(folder, readFileText(agentToolCredentialsPath(folder))).stored

const entryOf = (stored: Stored, id: string): Entry | null =>
  Object.hasOwn(stored, id) ? stored[id]!.entry : null

/**
 * Publishes `next` only while the file still holds `expected`, so a write from another Conidia on the
 * same home folder is never overwritten with what this one read before it. Answers whether it did.
 */
function publish(folder: string, expected: string | null, next: StoredFile): boolean {
  const path = agentToolCredentialsPath(folder)
  const unchanged = () => readFileText(path) === expected
  const serialized = serializeStoredFile(next)
  if (serialized === null) {
    if (!unchanged()) {
      return false
    }
    rmSync(path, { force: true })
    return true
  }
  let published = false
  writeSecureFile(path, serialized, {
    durable: true,
    shouldPublish: () => (published = unchanged())
  })
  return published
}

// One queue per folder for every write: the tools file and its credentials, sign-ins, refreshes and
// removals. A writer that waits on the network does so outside it and checks a revision inside it.
const queues = new Map<string, Promise<unknown>>()

/** Runs `work` after every earlier transaction on this folder's credentials has settled. */
export function agentToolCredentialsTransaction<T>(folder: string, work: () => Promise<T> | T) {
  const key = resolve(folder)
  const previous = queues.get(key) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(work)
  queues.set(key, next)
  void next
    .catch(() => undefined)
    .finally(() => {
      if (queues.get(key) === next) {
        queues.delete(key)
      }
    })
  return next
}

/** One header or source credential, opened and checked against its folder and id; null for none or a sign-in. */
export function readAgentToolCredential(folder: string, id: string): AgentToolCredential | null {
  return agentToolCredentialsReader(folder).credential(id)
}

/** The sign-in a credential id holds, or null when it holds none or something else. */
export function readAgentToolOAuth(folder: string, id: string): AgentToolOAuthEntry | null {
  return agentToolCredentialsReader(folder).oauth(id)
}

export type AgentToolCredentialsReader = {
  credential: (id: string) => AgentToolCredential | null
  oauth: (id: string) => AgentToolOAuthEntry | null
  /** An entry is stored under `id` but doesn't open here (sealed under another keychain, or moved). */
  unreadable: (id: string) => boolean
  /** Anything is stored under `id`, opened or not. */
  has: (id: string) => boolean
}

/**
 * `readAgentToolCredential` and `readAgentToolOAuth` for many ids from one read of the store, taken on
 * the first id asked for, so a caller with none reads nothing. Only the entries asked for are opened.
 */
export function agentToolCredentialsReader(folder: string): AgentToolCredentialsReader {
  let sealed: Stored | undefined
  const store = () => (sealed ??= readSealed(folder))
  const entry = (id: string) => entryOf(store(), id)
  return {
    credential: (id) => credentialOf(entry(id)),
    oauth: (id) => oauthOf(entry(id)),
    unreadable: (id) => Object.hasOwn(store(), id) && entry(id) === null,
    has: (id) => Object.hasOwn(store(), id)
  }
}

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

/**
 * Changes for an editor's stale check and the tools revision: saved values for headers, but only the
 * address and sign-in for an app Conidia signs in to, so a refreshed token restarts no chat.
 */
export function agentToolCredentialsFingerprint(folder: string, ids: ReadonlySet<string>): string {
  return JSON.stringify([...agentToolCredentialFingerprints(folder, ids)()])
}

/**
 * `agentToolCredentialsFingerprint`'s part for each credential, by id, from one read of the store taken
 * now; its entries are opened only the first time the answer is asked for, so a reader that never
 * needs it opens none.
 */
export function agentToolCredentialFingerprints(
  folder: string,
  ids: ReadonlySet<string>
): () => Map<string, unknown> {
  if (ids.size === 0) {
    return () => new Map()
  }
  // Let go of once the answer is made, so no opened entry outlives it.
  let sealed: Stored | undefined = readSealed(folder)
  let fingerprints: Map<string, unknown> | undefined
  return () => {
    if (!fingerprints) {
      const store = sealed!
      fingerprints = new Map(
        [...ids].sort().map((id) => {
          const slot = store[id]
          const entry = slot?.entry
          return [
            id,
            entry?.kind === 'oauth'
              ? [entry.kind, entry.url, entry.grant]
              : (slot?.envelope ?? null)
          ]
        })
      )
      sealed = undefined
    }
    return fingerprints
  }
}

/** Header names only, for an editor that shows which values are saved. */
export function agentToolCredentialHeaderNames(folder: string, id: string): string[] {
  const entry = entryOf(readSealed(folder), id)
  return entry && entry.kind !== 'oauth' ? Object.keys(entry.headers) : []
}

const signInManaged = () => new AgentFailureError('toolSignInManaged')

/**
 * Adds `added` and drops `removed`, inside the folder's transaction; answers the sign-ins it dropped,
 * for the caller to revoke. Saved headers never replace a sign-in.
 */
export function changeAgentToolCredentials(
  folder: string,
  added: ReadonlyMap<string, AgentToolCredential>,
  removed: ReadonlySet<string> = new Set()
): AgentToolOAuthEntry[] {
  if (added.size === 0 && removed.size === 0) {
    return []
  }
  refuseUnsealedSecrets(
    [...added.values()].some((credential) => Object.keys(credential.headers).length > 0)
  )
  const path = agentToolCredentialsPath(folder)
  const text = readFileText(path)
  const file = parseStoredFile(folder, text)
  const current = file.stored
  for (const id of added.keys()) {
    if (entryOf(current, id)?.kind === 'oauth') {
      throw signInManaged()
    }
  }
  const dropped: AgentToolOAuthEntry[] = []
  const ended: string[] = []
  for (const id of removed) {
    const opened = entryOf(current, id)
    // Never delete an entry that doesn't open here: keep unreadable envelopes untouched on disk.
    if (!opened) {
      continue
    }
    const oauth = oauthOf(opened)
    if (oauth) {
      dropped.push(oauth)
    }
    ended.push(id)
    delete current[id]
  }
  for (const [id, credential] of added) {
    const headers = { ...credential.headers }
    current[id] = sealEntry(
      folder,
      id,
      credential.source
        ? { kind: 'source', url: credential.url, source: credential.source, headers }
        : { kind: 'headers', url: credential.url, headers }
    )
  }
  if (added.size === 0 && ended.length === 0) {
    return []
  }
  if (!publish(folder, text, file)) {
    throw new AgentFailureError('toolCredentialsRaced')
  }
  announceAgentToolCredentialsEnded(folder, ended)
  return dropped
}

/**
 * Commits a sign-in in one step: `change` gets the stored entry (null when there is none) and answers
 * the next one, null to remove it, or `undefined` to leave it as it is. Each commit bumps the revision,
 * except a `statusOnly` one (no tokens change), so a refresh under way still commits its tokens.
 * `replaceUnreadable`: commit only over an entry that doesn't open here, which `change` sees as null.
 * Answers the entry as committed, or `undefined` when nothing was written.
 */
export function commitAgentToolOAuth(
  folder: string,
  id: string,
  change: (
    current: AgentToolOAuthEntry | null
  ) => { url: string; grant: number; record: AgentToolOAuthRecord } | null | undefined,
  {
    statusOnly = false,
    replaceUnreadable = false
  }: { statusOnly?: boolean; replaceUnreadable?: boolean } = {}
): AgentToolOAuthEntry | null | undefined {
  const path = agentToolCredentialsPath(folder)
  const text = readFileText(path)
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
    throw signInManaged()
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
  if (!publish(folder, text, file)) {
    return undefined
  }
  if (current && (next === null || next.grant !== current.grant || next.url !== current.url)) {
    announceAgentToolCredentialsEnded(folder, [id])
  }
  announceIfShownChanged(folder, current, next)
  return next === null ? null : { ...next, revision }
}

/** A deleted agent's credentials; answers its sign-ins for the caller to revoke. */
export function forgetAgentToolCredentials(folder: string): AgentToolOAuthEntry[] {
  let ids: string[] = []
  let entries: AgentToolOAuthEntry[] = []
  try {
    const stored = readSealed(folder)
    ids = Object.keys(stored)
    entries = Object.values(stored).flatMap((slot) => {
      const read = oauthOf(slot.entry)
      return read ? [read] : []
    })
  } catch {
    // An unreadable file still goes; there's nothing in it to revoke.
  }
  rmSync(agentToolCredentialsPath(folder), { force: true })
  announceAgentToolCredentialsEnded(folder, ids)
  return entries
}
