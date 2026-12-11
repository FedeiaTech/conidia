import { advanceAgentToolsEpoch, agentToolsEpoch } from '../agent-tools/agent-tools-revision'
import { agentToolRelay, type AgentToolRelay } from '../agent-tools/tool-relay/agent-tool-relay'
// Which MCP servers a new chat session gets from Conidia, decided on the host that runs it: the host's
// list, filtered by the session's agent and workspace.
import { mcpServerWorkspaceKeyOf } from '../../shared/mcp-servers/mcp-servers'
import { onMcpHostListSignInChanged } from './mcp-host-list-sign-in'
import {
  mcpHostListAtEpoch,
  mcpServersWithDigestsForLaunch,
  type McpHostListRead
} from './mcp-host-list-launch'
import { mcpHostListFolder } from './mcp-host-list-folder'
import { SessionMcpTools, type SessionHostMcpServers } from './session-mcp-tools'

// A Conidia sign-in to a host-list server is a list change its chats compare: only one whose server
// it is restarts (its digest names the grant, never a token refresh or a lost sign-in).
onMcpHostListSignInChanged(() => advanceAgentToolsEpoch(mcpHostListFolder()))

/** `sessionId`: a chat's, whose agent may keep its tools across a restart (absent: a check's). */
type LaunchRecord = { sessionId?: string; provider: string; location: { workspaceId: string } }
type HostWorkspace = { key: string | null } | 'any'

/** What a launch read of the host list: the server set this session resolved, and how to read it again. */
export type HostLaunchedTools = {
  folder: string
  agent: string
  workspace: HostWorkspace
  /** Each resolved server's digest, by name (`mcpServersForLaunch`). */
  digests: Readonly<Record<string, string>>
  /** The list's epoch read before it: Conidia's own writes and sign-ins since then advance it. */
  epoch: number
}

type HostRead = { host: SessionHostMcpServers; launched: HostLaunchedTools }

/** The host list's servers for this launch, maybe none; undefined when the list can't be read. */
async function hostServersFor(
  agent: string,
  workspace: HostWorkspace,
  given: string | undefined,
  read?: (folder: string, epoch: number) => ReturnType<McpHostListRead>
): Promise<HostRead | undefined> {
  const folder = given ?? mcpHostListFolder()
  // Read before the list: a write in between makes this launch look stale, never current.
  const epoch = agentToolsEpoch(folder)
  try {
    const { servers, sharedProcesses, digests } = await mcpServersWithDigestsForLaunch(
      agent,
      workspace,
      folder,
      read ? (listFolder) => read(listFolder, epoch) : undefined
    )
    return {
      host: { folder, servers, sharedProcesses },
      launched: { folder, agent, workspace, digests, epoch }
    }
  } catch (error) {
    // A broken list never stops a chat starting; its settings page shows the file's problem.
    console.warn(
      '[mcp-servers] the host list could not be read; this session starts without it',
      error
    )
    return undefined
  }
}

/**
 * The session's servers. `launched` is
 * what the session's next turns compare against to pick up a change to the servers it got; null
 * when the host list couldn't be read.
 */
export async function sessionMcpLaunchTools(
  record: LaunchRecord,
  launchDirectory: string,
  deps: {
    relay?: Pick<AgentToolRelay, 'grant'> &
      Partial<Pick<AgentToolRelay, 'hostRevocationGeneration'>>
    hostFolder?: string
    relays?: boolean
    /** The launch attempt the tools are for; its front pin is its own. */
    spawnToken?: string
  } = {}
): Promise<{ tools: SessionMcpTools; launched: HostLaunchedTools | null }> {
  const relay = deps.relay ?? agentToolRelay
  // Only an agent the terminal daemon runs may outlive the app, so only its tools reach a front.
  const keep =
    deps.relays && record.sessionId
      ? {
          keepFor: {
            chatKey: record.sessionId,
            cwd: launchDirectory,
            ...(deps.spawnToken ? { spawnToken: deps.spawnToken } : {})
          }
        }
      : {}
  const key = mcpServerWorkspaceKeyOf(record.location.workspaceId)
  const read = await hostServersFor(record.provider, { key }, deps.hostFolder)
  if (!read) {
    return { tools: SessionMcpTools.none, launched: null }
  }
  // Recorded even with no server on, so turning one on reaches the session's next turn.
  const tools =
    read.host.servers.length > 0
      ? await SessionMcpTools.for(
          relay,
          {
            owner: null,
            agent: record.provider,
            ...keep
          },
          { host: read.host }
        )
      : SessionMcpTools.none
  return { tools, launched: read.launched }
}

/**
 * No I/O: whether Conidia itself wrote or signed in to the host list since launch.
 * A host-list write may not touch this session's servers; `sessionLaunchToolsChanged` decides.
 */
export function sessionLaunchToolsOutdated(launched: HostLaunchedTools): boolean {
  return agentToolsEpoch(launched.folder) !== launched.epoch
}

/**
 * Whether a host-list server this session got, or would get now, changed. `delivered` is what the session's agent took of
 * the list at launch: a server it left out (its own of the name won) or an agent that takes none
 * makes an edit not this session's. The list is Conidia's own file, so it's reread only after Conidia
 * wrote or signed in to it; an edit that isn't this session's moves the recorded epoch on instead.
 */
export async function sessionLaunchToolsChanged(
  host: HostLaunchedTools,
  delivered: ReadonlySet<string> | 'ignored' | undefined
): Promise<boolean> {
  const epoch = agentToolsEpoch(host.folder)
  if (epoch === host.epoch || delivered === 'ignored') {
    host.epoch = epoch
    return false
  }
  const now = await hostServersFor(host.agent, host.workspace, host.folder, mcpHostListAtEpoch)
  if (!now) {
    // The list can't be read now: the next turn compares again, so a change isn't lost.
    return false
  }
  // Not knowing what it got, count every server it launched with as its own.
  const got = delivered ?? new Set(Object.keys(host.digests))
  if (touchesSession(host.digests, now.launched.digests, got)) {
    return true
  }
  // Not this session's: nothing to act on.
  host.epoch = epoch
  return false
}

type HostChanges = ReadonlyMap<string, 'removed' | 'changed'>
const NO_CHANGES: HostChanges = new Map()
/** The last comparison per launch, by list epoch: a tray polls status while nothing moves it. */
const comparedAt = new WeakMap<
  HostLaunchedTools,
  { epoch: number; changes: Promise<HostChanges> }
>()

/**
 * The host-list servers this running session got that Conidia has since removed or changed, by name:
 * the session keeps the launch's copy until its next turn restarts it. Compares only after Conidia
 * wrote or signed in to the list, once per list epoch, and moves nothing on, so
 * `sessionLaunchToolsChanged` still acts.
 */
export function sessionHostMcpChanges(
  host: HostLaunchedTools,
  delivered: ReadonlySet<string> | 'ignored' | undefined
): Promise<HostChanges> {
  if (delivered === 'ignored') {
    return Promise.resolve(NO_CHANGES)
  }
  const epoch = agentToolsEpoch(host.folder)
  if (epoch === host.epoch) {
    return Promise.resolve(NO_CHANGES)
  }
  const seen = comparedAt.get(host)
  if (seen?.epoch === epoch) {
    return seen.changes
  }
  // Not knowing what it got, count every server it launched with as its own.
  const got = delivered ?? new Set(Object.keys(host.digests))
  if (got.size === 0) {
    return Promise.resolve(NO_CHANGES)
  }
  const changes = compareHostServers(host, got).then((compared) => {
    // A list that can't be read now is compared again on the next poll.
    if (compared === null) {
      comparedAt.delete(host)
    }
    return compared ?? NO_CHANGES
  })
  comparedAt.set(host, { epoch, changes })
  return changes
}

async function compareHostServers(
  host: HostLaunchedTools,
  got: ReadonlySet<string>
): Promise<HostChanges | null> {
  const now = await hostServersFor(host.agent, host.workspace, host.folder, mcpHostListAtEpoch)
  if (!now) {
    return null
  }
  const after = now.launched.digests
  return new Map(
    Object.entries(host.digests).flatMap(([name, digest]) =>
      !got.has(name) || after[name] === digest
        ? []
        : [[name, Object.hasOwn(after, name) ? 'changed' : 'removed'] as const]
    )
  )
}

/** A new server whose name the agent's own config already has restarts once; reading the agent's
 *  config every turn to spare it would cost more. */
function touchesSession(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
  delivered: ReadonlySet<string>
): boolean {
  const leftOut = (name: string) => Object.hasOwn(before, name) && !delivered.has(name)
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].some(
    (name) => !leftOut(name) && before[name] !== after[name]
  )
}
