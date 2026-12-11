import { cmdShimArgument } from '../../agent-tools/agent-tools-claude'
// The servers a terminal pane of an agent gets from the host list, shaped for its CLI before relay
// addresses are filled in: saved env behind `conidia mcp exec` on this host, and in WSL everything that
// needs Conidia behind the guest's `conidia`.
import { access } from 'node:fs/promises'
import type { AgentToolServer } from '../../../shared/agent-tools'
import { mcpServerWorkspaceKeyOf } from '../../../shared/mcp-servers/mcp-servers'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { thisAppConidiaCliLauncher } from '../../cli/launchers/this-app-conidia-cli-launcher'
import {
  mcpServerEntriesForLaunch,
  type McpHostListRead,
  type McpLaunchEntry
} from '../mcp-host-list-launch'
import { mcpHostListFolder } from '../mcp-host-list-folder'
import {
  settleWslMountRoot,
  wslConnectServer,
  wslGuestConidiaLauncher,
  wslSavedEnvServer
} from './terminal-mcp-wsl-servers'

/** The `conidia` launcher this host's terminals run, and the user data it names its Conidia by; null when
 *  this host has none to run (a dev serve never installs one). */
async function conidiaCliLauncher(): Promise<{ launcher: string; userDataPath: string } | null> {
  if (!hasAppEnvironment()) {
    return null
  }
  const userDataPath = getAppEnvironment().getPath('userData')
  const launcher = thisAppConidiaCliLauncher(userDataPath)
  const found = launcher
    ? await access(launcher).then(
        () => true,
        () => false
      )
    : false
  return launcher && found ? { launcher, userDataPath } : null
}

/**
 * A command server with saved env as `conidia mcp exec <id>`: the CLI fetches the env from the running
 * Conidia and execs the real command, so no saved value sits in the agent's config, argv or env.
 * `CONIDIA_USER_DATA_PATH` is named outright since agents start servers with a trimmed environment.
 */
function throughConidiaExec(
  entry: McpLaunchEntry,
  launch: { agent: string; workspaceId: string | null },
  cli: { launcher: string; userDataPath: string } | null
): AgentToolServer | null {
  const { server } = entry
  if ('url' in server || Object.keys(server.env ?? {}).length === 0) {
    return server
  }
  if (!entry.id || !cli) {
    return null
  }
  const args = [
    'mcp',
    'exec',
    entry.id,
    '--agent',
    launch.agent,
    ...(launch.workspaceId ? ['--workspace', launch.workspaceId] : ['--outside-workspace'])
  ]
  // A dev build's Windows launcher is a .cmd, which Node-based agents can only start through cmd.
  const viaCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cli.launcher)
  return {
    name: server.name,
    command: viaCmd ? 'cmd' : cli.launcher,
    args: viaCmd ? ['/c', cli.launcher, ...args.map(cmdShimArgument)] : args,
    env: { CONIDIA_USER_DATA_PATH: cli.userDataPath }
  }
}

export type WslLaunch = { distro: string | null } | null

/**
 * The servers a pane of `agent` gets, shaped for a terminal. A command server Conidia runs once for
 * every session stays as it is here: SessionMcpTools points the agent at it through the relay. In
 * WSL, every server that needs Conidia goes through the guest's `conidia` (terminal-mcp-wsl-servers.ts).
 */
export async function terminalServers(
  agent: string,
  workspaceId: string | null,
  wsl: WslLaunch,
  deps: { hostFolder?: string; hostListRead?: McpHostListRead }
): Promise<{
  folder: string
  servers: AgentToolServer[]
  sharedProcesses: ReadonlyMap<string, string>
  bridged: AgentToolServer[]
}> {
  const folder = deps.hostFolder ?? mcpHostListFolder()
  const key = workspaceId ? mcpServerWorkspaceKeyOf(workspaceId) : null
  const { entries, sharedProcesses } = await mcpServerEntriesForLaunch(
    agent,
    { key },
    folder,
    deps.hostListRead
  )
  const shared = (server: AgentToolServer): boolean => sharedProcesses.has(server.name)
  const savedEnv = (server: AgentToolServer): boolean =>
    !('url' in server) && !shared(server) && Object.keys(server.env ?? {}).length > 0
  const relayed = (server: AgentToolServer): boolean =>
    'url' in server ? server.credential !== undefined : shared(server)
  const needsConidia = entries.some(({ server }) => savedEnv(server) || (wsl && relayed(server)))
  const cli = wsl || !needsConidia ? null : await conidiaCliLauncher()
  let resolvedWslDistro = wsl?.distro ?? null
  if (wsl && entries.length > 0) {
    // Guest paths (the launcher's here, the launch files' later) follow where this distro mounts
    // Windows drives, which it reports once per start.
    resolvedWslDistro = await settleWslMountRoot(wsl.distro)
  }
  const guest = wsl && needsConidia ? wslGuestConidiaLauncher(resolvedWslDistro) : null
  const wslLaunch = { agent, workspaceId, launcher: guest }
  const bridged: AgentToolServer[] = []
  const servers = entries.flatMap((entry) => {
    const { server } = entry
    const shaped = !wsl
      ? shared(server)
        ? server
        : throughConidiaExec(entry, { agent, workspaceId }, cli)
      : relayed(server)
        ? wslConnectServer(entry, wslLaunch)
        : savedEnv(server)
          ? wslSavedEnvServer(entry, wslLaunch)
          : server
    if (shaped && shaped !== server) {
      bridged.push(server)
    }
    return shaped ? [shaped] : []
  })
  // In WSL a shared server is already an `conidia mcp connect` entry, not a relay address.
  return { folder, servers, sharedProcesses: wsl ? new Map() : sharedProcesses, bridged }
}
