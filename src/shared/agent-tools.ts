// An agent's tools (MCP servers): its own, kept in its home folder through its agent's own per-folder
// mechanism, beside the ones it inherits from its owner's Claude Code or Codex.
import * as z from 'zod'
import type { AgentToolSignInStatus } from './agent-tool-sign-in'
import type { TuiAgent as BotAgent } from './agent-launch/catalog/tui-agent'
import { englishTranslate, type CopyTranslate } from './i18n/english-translate'
import { lazyZodSchema } from './schema/lazy-zod-schema'

export const AGENT_TOOL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const AgentToolName = lazyZodSchema(() => z.string().regex(AGENT_TOOL_NAME_PATTERN))

/** One of the agent's own servers, as its agent's config holds it. */
export const AGENT_TOOL_HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
export const AGENT_TOOL_ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
const Text = lazyZodSchema(() =>
  z
    .string()
    .max(4096)
    .refine((value) => !value.includes('\0'))
)
// React Native's URL reads username, password and origin with regexes over the whole text, so an `@`
// in a path (https://server.smithery.ai/@owner/mcp) reads as a user there; read the authority instead.
function agentToolUrlAuthority(value: string): { userinfo: string; hostPort: string } | null {
  const authority = /^https?:\/\/[/\\]*([^/?#\\]*)/i.exec(value)?.[1]
  if (authority === undefined) {
    return null
  }
  const at = authority.lastIndexOf('@')
  return { userinfo: at === -1 ? '' : authority.slice(0, at), hostPort: authority.slice(at + 1) }
}
/** A valid tool URL's origin, as `new URL().origin` gives it in Node and browsers. */
export function agentToolUrlOrigin(value: string): string {
  const scheme = /^https?:/i.exec(value)?.[0].toLowerCase() ?? ''
  const hostPort = (agentToolUrlAuthority(value)?.hostPort ?? '').toLowerCase()
  return `${scheme}//${hostPort.replace(scheme === 'https:' ? /:443$/ : /:80$/, '')}`
}
export const AgentToolUrl = lazyZodSchema(() =>
  z
    .string()
    .max(2048)
    .refine((value) => {
      try {
        new URL(value)
        // The authority read only matches http(s)://, so it settles the scheme too. An empty user and
        // password (`https://@host`, `https://:@host`) is no credential.
        const authority = agentToolUrlAuthority(value)
        return authority !== null && (authority.userinfo === '' || authority.userinfo === ':')
      } catch {
        return false
      }
    }, 'Use an HTTP or HTTPS URL without embedded credentials')
)
const Executable = lazyZodSchema(() =>
  Text.pipe(z.string().min(1).max(1024)).refine(
    (value) => value.trim() === value && !/[\r\n]/.test(value),
    'Enter one executable path'
  )
)
export const AgentToolServerSchema = lazyZodSchema(() =>
  z.union([
    z.object({
      name: AgentToolName,
      url: AgentToolUrl,
      transport: z.literal('http').optional(),
      headers: z
        .record(
          z.string().regex(AGENT_TOOL_HEADER_NAME_PATTERN),
          Text.refine((value) => !/[\r\n]/.test(value))
        )
        .optional(),
      /** Its headers, kept by the host outside the agent's folder; the agent reaches it through Conidia's relay. */
      credential: z
        .string()
        .regex(/^[A-Za-z0-9_-]{8,64}$/)
        .optional()
    }),
    z.object({
      name: AgentToolName,
      command: Executable,
      args: z.array(Text).max(64),
      env: z.record(z.string().regex(AGENT_TOOL_ENV_NAME_PATTERN), Text).optional()
    })
  ])
)
export type AgentToolServer = z.infer<typeof AgentToolServerSchema>

const SecretRow = lazyZodSchema(() =>
  z
    .strictObject({
      key: z.string().min(1).max(256),
      value: Text.optional(),
      keep: z.literal(true).optional()
    })
    .refine(
      (row) => (row.keep === true) !== (row.value !== undefined),
      'Enter a value or keep a saved value'
    )
)
const Secrets = lazyZodSchema(() => z.array(SecretRow).max(64))
export const AgentToolInputSchema = lazyZodSchema(() =>
  z.union([
    z.strictObject({
      name: AgentToolName,
      url: AgentToolUrl,
      transport: z.literal('http'),
      headers: Secrets
    }),
    z.strictObject({
      name: AgentToolName,
      command: Executable,
      args: z.array(Text).max(64),
      env: Secrets
    })
  ])
)
export type AgentToolInput = z.infer<typeof AgentToolInputSchema>
/** Why the editor can't save `input`, in the reader's words (English for main and the CLI). */
export function agentToolInputError(
  input: AgentToolInput,
  platform: NodeJS.Platform,
  t: CopyTranslate = englishTranslate
): string | null {
  if (!AgentToolInputSchema.safeParse(input).success) {
    return t('agentTools.tools.input.invalid', 'Enter a valid server name and URL or executable.')
  }
  const remote = 'url' in input
  const rows = remote ? input.headers : input.env
  const names = rows.map((row) =>
    remote || platform === 'win32' ? row.key.toLowerCase() : row.key
  )
  if (new Set(names).size !== rows.length) {
    return t(
      'agentTools.tools.input.namesRepeat',
      'Each header or environment name must be unique.'
    )
  }
  if (
    rows.some(
      (row) =>
        !(remote ? AGENT_TOOL_HEADER_NAME_PATTERN : AGENT_TOOL_ENV_NAME_PATTERN).test(row.key) ||
        (!row.keep && !row.value) ||
        (remote && /[\r\n]/.test(row.value ?? ''))
    )
  ) {
    return t(
      'agentTools.tools.input.rowInvalid',
      'Enter a valid name and value for every row, or remove the row.'
    )
  }
  return null
}

export type AgentToolSecretInput = z.infer<typeof SecretRow>
export type AgentToolMaskedSecret = { key: string; configured: boolean }
export type AgentToolDetails = {
  version: string
  server: { name: string } & (
    | { url: string; transport: 'http'; headers: AgentToolMaskedSecret[] }
    | { command: string; args: string[]; env: AgentToolMaskedSecret[] }
  )
}
export type AgentToolContext = {
  folder: string
  platform: NodeJS.Platform
  agent: BotAgent
}

/** What a row says is wrong; a working tool shows nothing. */
export type AgentToolProblem = { kind: 'sign-in' | 'failed' | 'unconfirmed'; detail?: string }

export type AgentOwnTool = {
  name: string
  /** The URL, or the command line that starts it. */
  detail: string
  /** Signs in in a browser through its agent's CLI (a remote server); a command never does. */
  remote: boolean
  /** Present only on a tool Conidia signs in to itself, whichever agent the agent runs. */
  signIn?: AgentToolSignInStatus
  /** Its saved key is missing or doesn't open on this computer, and its server offers no sign-in. */
  keyMissing?: true
}

/** A tool the agent gets from its owner's own config; read-only here. */
export type AgentInheritedTool = { name: string; plugin?: true }

export type AgentTools = {
  agent: BotAgent
  own: AgentOwnTool[]
  /** Read from Claude Code's or Codex's config; another agent's own config isn't read, so none. */
  inherited: AgentInheritedTool[]
  /** Whether its sessions also take the host's MCP server list; absent from an older host. */
  hostMcpServers?: boolean
}

export const agentToolDetail = (server: AgentToolServer): string =>
  'url' in server ? server.url : [server.command, ...server.args].join(' ')

// Words a package or host name carries that say nothing about which tool it is.
const NAME_NOISE = new Set([
  'mcp',
  'server',
  'servers',
  'api',
  'www',
  'app',
  'com',
  'io',
  'dev',
  'ai'
])

const meaningful = (words: readonly string[]): string =>
  words
    .map((word) => word.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter((word) => word && !NAME_NOISE.has(word))
    .join('-')
    .slice(0, 64)

/** A short name from a URL's host or a command's package: mcp.notion.com → notion. */
export function agentToolNameFrom(detail: string): string {
  let name: string
  try {
    name = meaningful(new URL(detail).hostname.split('.'))
  } catch {
    const parts = detail.trim().split(/\s+/)
    const pkg = parts.find((part, index) => index > 0 && !part.startsWith('-')) ?? parts[0] ?? ''
    // The package's own name, else its scope (@sentry/mcp-server → sentry); never its version.
    const [scope, base] = pkg.startsWith('@') ? pkg.slice(1).split('/') : [undefined, pkg]
    const words = (base ?? '').replace(/@[^@]*$/, '').split(/[-_.]/)
    name = meaningful(words) || meaningful([scope ?? ''])
  }
  return AGENT_TOOL_NAME_PATTERN.test(name) ? name : 'tool'
}

/** `name`, or the first of name-2, name-3… that nothing in `taken` uses. */
export function freeAgentToolName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) {
    return name
  }
  for (let n = 2; ; n += 1) {
    const candidate = `${name.slice(0, 64 - `-${n}`.length)}-${n}`
    if (!taken.has(candidate)) {
      return candidate
    }
  }
}
