// An agent's own tools: a file in its home folder that Conidia hands each of the agent's chats at launch (Claude
// as extra MCP config, Codex as thread config), so nothing is written to the owner's own agent config.
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeFileAtomicallyIfUnchanged } from '../filesystem/atomic-file-publication'
import { agentToolDetail, type AgentOwnTool, type AgentToolServer } from '../../shared/agent-tools'
import {
  advanceAgentToolsEpoch,
  agentToolsEpoch,
  agentToolsRevision,
  type AgentLaunchedTools
} from './agent-tools-revision'
import { agentToolsPath } from './agent-tools-path'
import { agentToolEntryExtras, type AgentToolEntry } from './agent-tool-entry-extras'
import {
  agentToolEntries,
  credentialsOf,
  hasInlineHeaders,
  readRawAgentToolsSnapshot as readRawSnapshot,
  type AgentToolsSnapshot
} from './agent-tools-snapshot'
import {
  agentToolCredentialsTransaction,
  changeAgentToolCredentials,
  commitAgentToolOAuth,
  newAgentToolCredentialId,
  agentToolCredentialsReader,
  type AgentToolCredential,
  type AgentToolCredentialsReader
} from './agent-tool-credentials'
import { readAgentToolCredentialsReader } from './agent-tool-credentials-async'
import {
  knownLostAgentToolLogins,
  type AgentToolLostLoginFix
} from './tool-oauth/agent-tool-lost-login'

/** A credential saved with a tools change: saved or sourced headers, or a new Conidia sign-in. */
export type AgentToolNewCredential = AgentToolCredential | { url: string; signIn: true }
import { revokeAgentToolSignIns } from './tool-oauth/agent-tool-oauth-revoke'
import { agentToolSignInStatusOf } from './tool-oauth/agent-tool-oauth-tokens'

const stale = () =>
  new Error('Tools changed since this editor opened. Close and reopen it before saving.')

export { agentToolsPath }
export { agentToolEntries, type AgentToolsSnapshot } from './agent-tools-snapshot'

/**
 * Writes `entries`, moving any header values into the host's credential store. An entry's `extras`
 * replaces its server's kept extra keys; without them they carry over from its previous entry.
 */
function writeServers(
  folder: string,
  snapshot: AgentToolsSnapshot,
  entries: readonly AgentToolChange[],
  {
    rename,
    credentials = new Map(),
    file = snapshot.file,
    replaceSignInWithHeaders = false
  }: Pick<ChangeOptions, 'rename' | 'credentials' | 'replaceSignInWithHeaders'> & {
    file?: AgentToolsSnapshot['file']
  } = {}
): boolean {
  const added = new Map<string, AgentToolCredential>()
  // New sign-ins start signed out, created with the file write and rolled back with it.
  const signIns = new Map<string, string>()
  for (const [id, credential] of credentials) {
    if ('signIn' in credential) {
      signIns.set(id, credential.url)
    } else {
      added.set(id, credential)
    }
  }
  // Names are unique in a read file, so each entry finds its previous one without a search.
  const previousByName = new Map(file.servers.map((entry) => [entry.name, entry]))
  // Nothing changes the store before this write's own changes below, so one read answers every row.
  const saved = agentToolCredentialsReader(folder)
  const stored = entries.map(({ server, extras }): Record<string, unknown> => {
    const previous = previousByName.get(rename?.to === server.name ? rename.from : server.name)
    const unknown = agentToolEntryExtras(extras ?? previous)
    if (!('url' in server)) {
      return { ...unknown, ...server }
    }
    const { headers, credential, ...rest } = server
    // A row other than the one edited, with the address and credential it had and no values to
    // save, can't newly hold a sign-in for another app; every other row's is checked.
    const checked =
      rename?.to === server.name ||
      previous?.url !== server.url ||
      previous?.credential !== credential ||
      Object.keys(headers ?? {}).length > 0
    const signIn = credential && checked ? saved.oauth(credential) : null
    if (signIn && signIn.url !== server.url) {
      // A new address is another app to sign in to: the old sign-in goes, and a new one starts out.
      const id = newAgentToolCredentialId()
      signIns.set(id, server.url)
      return { ...unknown, ...rest, credential: id }
    }
    if (headers && Object.keys(headers).length > 0) {
      // The same id across edits keeps a running chat's relay address working with the new values;
      // host MCP edits can replace an OAuth sign-in with headers while agent edits keep refusing it.
      const previousId = typeof previous?.credential === 'string' ? previous.credential : undefined
      const reusablePreviousId =
        previousId && !(replaceSignInWithHeaders && saved.oauth(previousId))
          ? previousId
          : undefined
      const id = credential ?? reusablePreviousId ?? newAgentToolCredentialId()
      added.set(id, { url: server.url, headers })
      return { ...unknown, ...rest, credential: id }
    }
    return { ...unknown, ...rest, ...(credential ? { credential } : {}) }
  })
  const kept = new Set(
    stored.flatMap((server) => (typeof server.credential === 'string' ? [server.credential] : []))
  )
  const removed = new Set([...credentialsOf(snapshot.servers)].filter((id) => !kept.has(id)))
  const text = `${JSON.stringify({ ...file, servers: stored }, null, 2)}\n`
  // A change that changes nothing (a switch already where it's set) writes nothing.
  if (text === snapshot.text && added.size === 0 && signIns.size === 0 && removed.size === 0) {
    return false
  }
  const replaced = new Map(
    [...added.keys()].flatMap((id) => {
      const values = saved.credential(id)
      return values ? [[id, values] as const] : []
    })
  )
  // The file still names the old values when its write fails: put them back, drop only new ids
  // and the sign-ins this write created.
  const created: string[] = []
  const rollBack = () => {
    changeAgentToolCredentials(
      folder,
      replaced,
      new Set([...added.keys()].filter((id) => !replaced.has(id)))
    )
    for (const id of created) {
      commitAgentToolOAuth(folder, id, () => null)
    }
  }
  // Publishes every value or throws having written none, so a refusal has nothing to roll back.
  changeAgentToolCredentials(folder, added)
  let written: boolean
  try {
    for (const [id, url] of signIns) {
      const entry = commitAgentToolOAuth(folder, id, (current) =>
        current ? undefined : { url, grant: 0, record: { resource: url } }
      )
      if (!entry) {
        throw new Error('The agent’s tool credentials changed in another Conidia. Try again.')
      }
      created.push(id)
    }
    written = writeFileAtomicallyIfUnchanged(
      agentToolsPath(folder),
      snapshot.text,
      text,
      // Older files hold header values inline: an earlier copy is never kept beside it.
      { mode: 0o600, credential: true }
    )
  } catch (error) {
    rollBack()
    throw error
  }
  if (!written) {
    rollBack()
    throw stale()
  }
  revokeAgentToolSignIns(changeAgentToolCredentials(folder, new Map(), removed))
  return true
}

/** The file as it stands; header values an older Conidia left inline move to the credential store first. */
async function readMigratedSnapshot(folder: string): Promise<AgentToolsSnapshot> {
  const snapshot = await readRawSnapshot(folder)
  if (!snapshot.servers.some(hasInlineHeaders)) {
    return snapshot
  }
  await mkdir(dirname(agentToolsPath(folder)), { recursive: true })
  writeServers(folder, snapshot, agentToolEntries(snapshot))
  return readRawSnapshot(folder)
}

export function readAgentToolsSnapshot(folder: string): Promise<AgentToolsSnapshot> {
  return agentToolCredentialsTransaction(folder, () => readMigratedSnapshot(folder))
}

export async function readAgentToolServers(folder: string): Promise<AgentToolServer[]> {
  return (await readAgentToolsSnapshot(folder)).servers
}

/**
 * `credentials` are saved with the change, for servers that name them: headers from a source, or a
 * new signed-out sign-in (`{ url, signIn: true }`) for a tool Conidia signs in to.
 */
export function changeAgentToolServers(
  folder: string,
  change: (servers: AgentToolServer[]) => AgentToolServer[],
  expectedVersion?: string,
  rename?: { from: string; to: string },
  credentials?: ReadonlyMap<string, AgentToolNewCredential>
): Promise<void> {
  // Each server's extras carry over from its previous entry inside the write.
  const changeServers = (snapshot: AgentToolsSnapshot) =>
    change([...snapshot.servers]).map((server) => ({ server }))
  return changeSnapshot(folder, changeServers, { expectedVersion, rename, credentials })
}

/** A server to write; with `extras`, they replace the ones its entry kept. */
type AgentToolChange = { server: AgentToolServer; extras?: Record<string, unknown> }

type ChangeOptions = {
  expectedVersion?: string
  rename?: { from: string; to: string }
  credentials?: ReadonlyMap<string, AgentToolNewCredential>
  topLevel?: (file: Readonly<Record<string, unknown>>) => Record<string, unknown>
  replaceSignInWithHeaders?: boolean
}

/** As `changeAgentToolServers`; the change can also set each server's extra keys, and `topLevel`
 *  the file's own keys beside `servers`. */
export function changeAgentToolEntries(
  folder: string,
  change: (entries: AgentToolEntry[]) => AgentToolChange[],
  options: ChangeOptions = {}
): Promise<void> {
  return changeSnapshot(folder, (snapshot) => change(agentToolEntries(snapshot)), options)
}

function changeSnapshot(
  folder: string,
  change: (snapshot: AgentToolsSnapshot) => AgentToolChange[],
  { expectedVersion, rename, credentials, topLevel, replaceSignInWithHeaders }: ChangeOptions
): Promise<void> {
  return agentToolCredentialsTransaction(folder, async () => {
    const snapshot = await readMigratedSnapshot(folder)
    if (expectedVersion !== undefined && expectedVersion !== snapshot.version) {
      throw stale()
    }
    const entries = change(snapshot)
    const file = topLevel
      ? { ...topLevel(snapshot.file), servers: snapshot.file.servers }
      : undefined
    await mkdir(dirname(agentToolsPath(folder)), { recursive: true })
    if (
      writeServers(folder, snapshot, entries, {
        rename,
        credentials,
        file,
        replaceSignInWithHeaders
      })
    ) {
      advanceAgentToolsEpoch(folder)
    }
  })
}

/** The revision a launch would read now; concurrent asks for one folder share a read. */
const revisionReads = new Map<string, Promise<string>>()
export function currentAgentToolsRevision(folder: string): Promise<string> {
  const running = revisionReads.get(folder)
  if (running) {
    return running
  }
  const epoch = agentToolsEpoch(folder)
  const read = readAgentToolsSnapshot(folder)
    .then((snapshot) => agentToolsRevision(snapshot.version, epoch))
    .finally(() => revisionReads.delete(folder))
  revisionReads.set(folder, read)
  return read
}

export async function writeAgentToolServers(
  folder: string,
  servers: readonly AgentToolServer[]
): Promise<void> {
  await changeAgentToolServers(folder, () => [...servers])
}

/** `folder` is the agent's home, where a tool Conidia signs in to has its sign-in. */
export function agentOwnTool(server: AgentToolServer, folder: string): AgentOwnTool {
  return ownTool(server, agentToolCredentialsReader(folder), false)
}

/**
 * `agentOwnTool` for every server, from one read of the credential store. `unreadable`: a saved entry
 * that doesn't open here reads as a lost sign-in, for a list whose sign-in can replace it.
 */
export function agentOwnTools(
  servers: readonly AgentToolServer[],
  folder: string,
  { unreadable = false }: { unreadable?: boolean } = {}
): AgentOwnTool[] {
  const reader = agentToolCredentialsReader(folder)
  return servers.map((server) => ownTool(server, reader, unreadable))
}

/**
 * `agentOwnTools` for a tools list: a tool whose saved login is lost says how to replace it, as its
 * server last answered; the list never waits on a server.
 */
export async function listedAgentOwnTools(
  servers: readonly AgentToolServer[],
  folder: string
): Promise<AgentOwnTool[]> {
  const reader = await readAgentToolCredentialsReader(folder, servers)
  const lost = knownLostAgentToolLogins(reader, servers, folder)
  return servers.map((server) => ownTool(server, reader, false, lost))
}

function ownTool(
  server: AgentToolServer,
  reader: AgentToolCredentialsReader,
  unreadable: boolean,
  lost: ReadonlyMap<string, AgentToolLostLoginFix> = new Map()
): AgentOwnTool {
  const credential = 'url' in server ? server.credential : undefined
  const fix = credential ? lost.get(credential) : undefined
  const signIn = credential
    ? (agentToolSignInStatusOf(reader.oauth(credential)) ??
      (unreadable && reader.unreadable(credential)
        ? ({ state: 'lost', unreadable: true } as const)
        : fix === 'sign-in'
          ? ({ state: 'lost' } as const)
          : null))
    : null
  return {
    name: server.name,
    detail: agentToolDetail(server),
    // A tool with saved values or Conidia's own sign-in goes through Conidia's relay; its CLI never signs in.
    remote: 'url' in server && !server.credential,
    ...(signIn ? { signIn } : {}),
    ...(fix === 'key' ? { keyMissing: true as const } : {})
  }
}

/** An agent's own servers for a launch in its home folder. `launched` comes from the same read, so a
 *  write during launch can't look applied. */
export async function readBotLaunchServers(folder: string): Promise<{
  servers: AgentToolServer[]
  launched: AgentLaunchedTools
}> {
  // Read before the file: a write in between makes this launch look stale, never current.
  const epoch = agentToolsEpoch(folder)
  const snapshot = await readAgentToolsSnapshot(folder)
  return {
    servers: snapshot.servers,
    launched: { folder, revision: agentToolsRevision(snapshot.version, epoch), epoch }
  }
}
