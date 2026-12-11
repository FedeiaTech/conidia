// An agent's tools on the host that runs it: kept in its home folder, checked and signed in through its
// agent's own CLI, under the account its next turn uses.
import { AgentFailureError } from '../../shared/agent-tools/agent-failure-copy'
import { setTimeout as delay } from 'node:timers/promises'
import { runProcess } from '@conidia/process-host'
import { z } from 'zod'
import type {
  AgentInheritedTool,
  AgentToolProblem,
  AgentTools,
  AgentToolServer,
  AgentToolInput
} from '../../shared/agent-tools'
import { runCodexAppServerSession } from '../codex/app-server/codex-app-server-session'
import { readClaudeInheritedTools } from './agent-tools-claude'
import {
  codexAgentToolsThreadConfig,
  codexTakenToolProblems,
  codexToolProblems,
  readCodexInheritedToolNames,
  readCodexStdioToolNames
} from './agent-tools-codex'
import {
  listedAgentOwnTools,
  readAgentToolServers,
  changeAgentToolServers,
  type AgentToolNewCredential
} from './agent-tools-file'
import { resolveAgentToolInput, withSavedAgentToolHeaders } from './agent-tool-details'
import { claudeAgentToolProblems } from './agent-tools-claude-check'
import { acpLaunchSpecFor } from '../acp/launch/acp-launch-registry'
import { redactAgentToolProblems } from './agent-tool-redaction'
import { cliWithLaunchTools, withRelayProblems } from './agent-launch-tools'
import type { SessionMcpTools } from '../mcp-servers/session-mcp-tools'
import {
  hasAgentToolsCli,
  type AgentToolsCli,
  type AgentToolsFolder,
  type AgentToolsHome
} from './agent-tools-home'
import { readAgentToolCredentialsReader } from './agent-tool-credentials-async'
import { lostAgentToolLoginProblems, lostAgentToolLogins } from './tool-oauth/agent-tool-lost-login'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

export { hasAgentToolsCli, type AgentToolsCli, type AgentToolsFolder, type AgentToolsHome }

const StartedThread = lazyZodSchema(() => z.object({ thread: z.object({ id: z.string() }) }))

const CLI_TIMEOUT_MS = 60_000

const cliEnv = (cli: AgentToolsCli): Record<string, string> =>
  cli.agent === 'codex' && cli.accountHome ? { ...cli.env, CODEX_HOME: cli.accountHome } : cli.env

export function runAgentToolsCli(cli: AgentToolsCli, args: readonly string[], cwd = cli.folder) {
  return runProcess({
    program: cli.command,
    args: [...cli.prefixArgs, ...args],
    cwd,
    env: cliEnv(cli),
    timeoutMs: CLI_TIMEOUT_MS
  })
}

export function codexSession<T>(
  cli: AgentToolsCli,
  timeoutMs: number,
  body: Parameters<typeof runCodexAppServerSession<T>>[1],
  signal?: AbortSignal
): Promise<T> {
  return runCodexAppServerSession(
    {
      command: cli.command,
      args: [...cli.prefixArgs, 'app-server'],
      cwd: cli.folder,
      cliPath: cli.command,
      env: cliEnv(cli),
      timeoutMs,
      treeKillOnFinish: true,
      signal
    },
    body
  ).catch(() => {
    throw new AgentFailureError('toolCodexCheckFailed')
  })
}

/** A thread in the agent folder with the agent's own servers, as its turns start one. */
export async function codexThread(
  rpc: Parameters<Parameters<typeof runCodexAppServerSession>[1]>[0],
  cli: AgentToolsCli,
  tools: SessionMcpTools,
  ownerStdioNames: ReadonlySet<string>
): Promise<string> {
  const started = await rpc.request('thread/start', {
    cwd: cli.folder,
    ephemeral: true,
    config: codexAgentToolsThreadConfig(tools, ownerStdioNames)
  })
  const id = StartedThread.safeParse(started).data?.thread.id
  if (!id) {
    throw new AgentFailureError('toolCodexNoThread')
  }
  return id
}

/** The tools the agent gets from its owner's own Claude Code or Codex config; none read for another agent. */
export async function inheritedTools(cli: AgentToolsHome): Promise<AgentInheritedTool[]> {
  if (cli.agent === 'claude') {
    return await readClaudeInheritedTools(cli.accountHome)
  }
  if (cli.agent !== 'codex') {
    return []
  }
  const names = cli.accountHome ? await readCodexInheritedToolNames(cli.accountHome) : []
  return names.map((name) => ({ name }))
}

/** The owner's Codex stdio servers, read from the same config.toml as its inherited tools. */
export async function codexStdioToolNames(cli: AgentToolsCli): Promise<ReadonlySet<string>> {
  return cli.accountHome ? await readCodexStdioToolNames(cli.accountHome) : new Set()
}

export async function listAgentTools(cli: AgentToolsHome): Promise<AgentTools> {
  const [servers, inherited] = await Promise.all([
    readAgentToolServers(cli.folder),
    inheritedTools(cli)
  ])
  return {
    agent: cli.agent,
    own: await listedAgentOwnTools(servers, cli.folder),
    inherited
  }
}

type ProblemsScope = { remote?: boolean; only?: ReadonlySet<string>; signal?: AbortSignal }

/**
 * Only the agent's own tools that need something; a working one isn't listed. `remote` checks only
 * the URL servers (no command starts), `only` just those it names; `signal` stops the check.
 */
export async function agentToolProblems(
  cli: AgentToolsHome,
  { remote = false, only, signal }: ProblemsScope = {}
): Promise<Record<string, AgentToolProblem>> {
  const own = (await readAgentToolServers(cli.folder)).filter(
    (tool) => only?.has(tool.name) ?? true
  )
  // Its chats start without them, so each row says why instead of looking ready.
  const off = acpLaunchSpecFor(cli.agent)?.agentToolsOff
  if (off) {
    const detail = `Off: ${off}.`
    return Object.fromEntries(own.map((server) => [server.name, { kind: 'failed', detail }]))
  }
  const scoped = own.filter((server) => !remote || 'url' in server)
  // Codex runs the owner's stdio server of a taken name instead, even for a tool Conidia signs in to.
  const ownerStdioNames = cli.agent === 'codex' ? await codexStdioToolNames(cli) : new Set<string>()
  // A tool Conidia signs in to has its state from Conidia's own store; checking it would start it. One
  // whose saved login is lost is known without a check, which would only meet the relay's refusal.
  signal?.throwIfAborted()
  const reader = await readAgentToolCredentialsReader(cli.folder, scoped)
  const lost = lostAgentToolLoginProblems(scoped, await lostAgentToolLogins(reader, scoped, signal))
  signal?.throwIfAborted()
  const taken = { ...lost, ...codexTakenToolProblems(scoped, ownerStdioNames) }
  const skipCred = (id: string | undefined) =>
    Boolean(id && (reader.oauth(id) || reader.unreadable(id)))
  const servers = scoped.filter(
    (s) => !Object.hasOwn(taken, s.name) && !('url' in s && skipCred(s.credential))
  )
  // Another agent has no CLI check, so its rows show no problem, as a Claude or Codex row it confirmed.
  if (servers.length === 0 || !hasAgentToolsCli(cli)) {
    return taken
  }
  signal?.throwIfAborted()
  const names = servers.map((server) => server.name)
  const launch = await cliWithLaunchTools(cli, servers)
  if (cli.agent === 'claude') {
    const checked = await claudeAgentToolProblems(launch.cli, launch.tools, signal)
    return {
      ...withRelayProblems(cli, servers, redactAgentToolProblems(checked, servers)),
      ...taken
    }
  }
  return codexSession(
    launch.cli,
    CLI_TIMEOUT_MS,
    async (rpc) => {
      const threadId = await codexThread(rpc, launch.cli, launch.tools, ownerStdioNames)
      const deadline = Date.now() + 30_000
      let problems: Map<string, AgentToolProblem>
      do {
        signal?.throwIfAborted()
        const answer = await rpc.request('mcpServerStatus/list', {
          threadId,
          detail: 'toolsAndAuthOnly'
        })
        problems = codexToolProblems(answer, names)
        if (![...problems.values()].some((problem) => problem.kind === 'unconfirmed')) {
          break
        }
        await delay(100, undefined, { signal })
      } while (Date.now() < deadline)
      return {
        ...withRelayProblems(cli, servers, redactAgentToolProblems(problems, servers)),
        ...taken
      }
    },
    signal
  )
}

/** A name the agent or its owner already uses would merge into, or shadow, the other server. */
export async function agentToolNameTaken(
  cli: AgentToolsHome,
  name: string,
  editingName?: string
): Promise<AgentFailureError | null> {
  const [servers, inherited] = await Promise.all([
    readAgentToolServers(cli.folder),
    inheritedTools(cli)
  ])
  if (servers.some((server) => server.name === name && server.name !== editingName)) {
    return new AgentFailureError('toolNameTaken', { name })
  }
  const agent = cli.agent === 'claude' ? 'Claude Code' : 'Codex'
  return inherited.some((tool) => !tool.plugin && tool.name === name)
    ? new AgentFailureError('toolNameTakenByAgent', { agent, name })
    : null
}

export async function addAgentTool(
  cli: AgentToolsHome,
  server: AgentToolServer,
  credentials?: ReadonlyMap<string, AgentToolNewCredential>
): Promise<void> {
  const taken = await agentToolNameTaken(cli, server.name)
  if (taken) {
    throw taken
  }
  await changeAgentToolServers(
    cli.folder,
    (servers) => {
      if (servers.some((entry) => entry.name === server.name)) {
        throw new AgentFailureError('toolNameTaken', { name: server.name })
      }
      return [...servers, server]
    },
    undefined,
    undefined,
    credentials
  )
}

export async function updateAgentTool(
  cli: AgentToolsHome,
  name: string,
  version: string,
  input: AgentToolInput
): Promise<AgentToolServer> {
  const taken = await agentToolNameTaken(cli, input.name, name)
  if (taken) {
    throw taken
  }
  let updated: AgentToolServer | undefined
  await changeAgentToolServers(
    cli.folder,
    (servers) => {
      const previous = servers.find((entry) => entry.name === name)
      if (!previous) {
        throw new AgentFailureError('toolGone')
      }
      updated = resolveAgentToolInput(input, withSavedAgentToolHeaders(cli.folder, previous))
      const replacement = updated
      return servers.map((server) => (server.name === name ? replacement : server))
    },
    version,
    { from: name, to: input.name }
  )
  if (!updated) {
    throw new AgentFailureError('toolNotUpdated')
  }
  return updated
}
