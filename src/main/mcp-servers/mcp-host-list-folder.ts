import { join } from 'node:path'
import { getProfileUserDataPath } from '../conidia-profiles/profile-storage-paths'

/** `<userData>/mcp-servers`; the host's MCP list is `.conidia/agent-tools.json` inside, as in an agent's home. */
export const mcpHostListFolder = (): string => join(getProfileUserDataPath(), 'mcp-servers')
