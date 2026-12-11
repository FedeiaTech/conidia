// A tools-file server entry's keys beyond the tools schema, kept across writes as they are; the
// host MCP list keeps its own per-server fields there.
import type { AgentToolServer } from '../../shared/agent-tools'

const KNOWN_KEYS = ['name', 'url', 'transport', 'headers', 'credential', 'command', 'args', 'env']

/** A server with the keys its entry carries beyond the tools schema. */
export type AgentToolEntry = { server: AgentToolServer; extras: Record<string, unknown> }

export const agentToolEntryExtras = (
  stored: Record<string, unknown> | undefined
): Record<string, unknown> =>
  Object.fromEntries(Object.entries(stored ?? {}).filter(([key]) => !KNOWN_KEYS.includes(key)))
