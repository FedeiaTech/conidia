/** Injected session identity resolves the orchestration caller without guessing a terminal. Valid only on the same host/user: refuse claims across SSH, pairing or WSL, and omit it from SSH passthrough. */
import { CONIDIA_SESSION_ADDRESS_PREFIX } from '../../identity/conidia-session-address-prefix'
import { isStructuredWorkerHandle } from '../../../orchestration/workers/structured-worker-handle'
import { CONIDIA_STRUCTURED_SESSION_ENV } from '../../../agent-launch/environment/structured-session-marker'
import {
  RUNTIME_SOURCE_ID_ENV,
  RUNTIME_SOURCE_INCARNATION_ENV,
  RUNTIME_SOURCE_PROFILE_PATH_ENV
} from '../../../remote-runtime/host-catalog/runtime-source-env'

export const CONIDIA_AGENT_SESSION_ID_ENV = 'CONIDIA_AGENT_SESSION_ID'

/** The reservation token distinguishes its live child from a process that reused the PID. */
export const CONIDIA_AGENT_SESSION_SPAWN_TOKEN_ENV = 'CONIDIA_AGENT_SESSION_SPAWN_TOKEN'

/** Set per session by a tool process several chats share, which can't carry any one chat's identity:
 *  Conidia's CLI trades it with this host for that session's identity once per command. */
export const CONIDIA_AGENT_SESSION_TOOL_TOKEN_ENV = 'CONIDIA_AGENT_SESSION_TOOL_TOKEN'

/** Set on a shared ACP server process whose tools read their per-session token from disk. */
export const CONIDIA_SHARED_TOOL_PROCESS_PROVIDER_ENV = 'CONIDIA_SHARED_TOOL_PROCESS_PROVIDER'

/** Where Conidia publishes each session of a shared tool process: the variable that names the tool's
 *  session, the process's home (and its default) and the folder under it. An agent's file says so, so
 *  Conidia's CLI refuses an agent's tool whose token never arrived instead of running it as the owner. */
export const SHARED_TOOL_PROCESS_SESSION_FILES = [
  {
    provider: 'hermes',
    // A delegated subagent and the rest of a compressed turn get a new session id; the chat id stays.
    sessionIdEnvs: ['HERMES_SESSION_ID', 'HERMES_SESSION_CHAT_ID'],
    homeEnv: 'HERMES_HOME',
    defaultHome: '.hermes',
    dir: 'conidia-sessions',
    readsTokenFromFile: false
  },
  {
    provider: 'antigravity',
    // Shared `agy acp` exports these to every tool shell without a plugin.
    sessionIdEnvs: ['ANTIGRAVITY_CONVERSATION_ID'],
    homeEnv: 'ANTIGRAVITY_APP_DATA_DIR',
    defaultHome: '.gemini/antigravity-cli',
    dir: 'conidia-sessions',
    readsTokenFromFile: true
  }
] as const
/** The session ids Conidia writes and reads as file names. */
export const SHARED_TOOL_PROCESS_SESSION_ID_PATTERN = '[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}'
/** Set in an agent session's published file; never an environment name, so it is never injected. */
export const SHARED_TOOL_PROCESS_BOT_FIELD = 'conidiaBot'

/** An agent run's key to Conidia's agent tool relay; the host names the calling agent by it, never by the session id. */
export const AGENT_TOOLS_TOKEN_ENV = 'CONIDIA_AGENT_TOOLS_TOKEN'

/** A non-agent session's key to the relay for its host's MCP servers; it names no agent. */
export const MCP_TOKEN_ENV = 'CONIDIA_MCP_TOKEN'

/** Which runtime the `conidia` CLI targets; an inherited one points a child's CLI at another Conidia. */
export const REMOTE_RUNTIME_SELECTOR_ENV_KEYS = [
  'CONIDIA_ENVIRONMENT',
  'CONIDIA_PAIRING_CODE',
  'CONIDIA_REMOTE_PAIRING'
] as const

/** The names that route Conidia's CLI, as the seal sets them; a shared process's tools need them too,
 *  and one the seal left unset must not keep the value of whoever started the shared process. */
export const SHARED_TOOL_PROCESS_CLI_ENV: readonly string[] = [
  CONIDIA_STRUCTURED_SESSION_ENV,
  'CONIDIA_USER_DATA_PATH',
  'CONIDIA_CLI_COMMAND',
  ...REMOTE_RUNTIME_SELECTOR_ENV_KEYS,
  RUNTIME_SOURCE_ID_ENV,
  RUNTIME_SOURCE_INCARNATION_ENV,
  RUNTIME_SOURCE_PROFILE_PATH_ENV
]

/** What names the calling chat or agent: a process other chats share must never carry one chat's. */
export const CALLER_IDENTITY_ENV: readonly string[] = [
  CONIDIA_AGENT_SESSION_ID_ENV,
  'CONIDIA_TERMINAL_HANDLE',
  AGENT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV
]

export function readInjectedBotToken(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  const value = env[AGENT_TOOLS_TOKEN_ENV]?.trim()
  return value ? value : undefined
}

export function readInjectedAgentSessionId(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  const value = env[CONIDIA_AGENT_SESSION_ID_ENV]?.trim()
  return value ? value : undefined
}

/** Match the resolved host mailbox address: workers retain their minted handle; other sessions use conidia_session_id:<id>. The CLI cannot call the host resolver. */
export function injectedSessionAddress(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  const sessionId = readInjectedAgentSessionId(env)
  if (!sessionId) {
    return undefined
  }
  const ownHandle = env.CONIDIA_TERMINAL_HANDLE
  return isStructuredWorkerHandle(ownHandle)
    ? ownHandle
    : `${CONIDIA_SESSION_ADDRESS_PREFIX}${sessionId}`
}
