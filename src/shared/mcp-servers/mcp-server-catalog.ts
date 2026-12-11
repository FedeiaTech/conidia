// The servers "Add an MCP server" lists on desktop and phone: the vendors' MCP apps agents use, plus
// the two that agents reach through Conidia's own connectors instead (GitHub, Linear).
import { AGENT_MCP_APPS, type AgentMcpApp } from '../agent-tools/agent-mcp-apps'

export type McpServerCatalogCategory = 'coding' | 'chat' | 'monitoring' | 'docs' | 'more'

export const MCP_SERVER_CATALOG_CATEGORIES: readonly McpServerCatalogCategory[] = [
  'coding',
  'chat',
  'monitoring',
  'docs',
  'more'
]

/** With `headers`, the server takes a token: Add opens Custom server prefilled instead of adding it. */
export type McpServerCatalogEntry = Omit<AgentMcpApp, 'category'> & {
  category: McpServerCatalogCategory
  headers?: readonly { key: string; value: string }[]
}

const GITHUB: McpServerCatalogEntry = {
  id: 'github',
  name: 'GitHub',
  line: 'Issues, pull requests and code search',
  url: 'https://api.githubcopilot.com/mcp/',
  signIn: 'none',
  headers: [{ key: 'Authorization', value: 'Bearer ' }],
  category: 'coding'
}

const LINEAR: McpServerCatalogEntry = {
  id: 'linear',
  name: 'Linear',
  line: 'Read and update issues and projects',
  url: 'https://mcp.linear.app/mcp',
  signIn: 'browser',
  category: 'docs'
}

// The finer categories past the four named here (mail, sales, design) read as More.
const categoryOf = (category: AgentMcpApp['category']): McpServerCatalogCategory =>
  MCP_SERVER_CATALOG_CATEGORIES.find((named) => named === category) ?? 'more'

function catalogEntry({ category, ...app }: AgentMcpApp): McpServerCatalogEntry {
  return { ...app, category: categoryOf(category) }
}

export const MCP_SERVER_CATALOG: readonly McpServerCatalogEntry[] = [
  GITHUB,
  ...AGENT_MCP_APPS.map(catalogEntry).flatMap((entry) =>
    entry.id === 'atlassian' ? [LINEAR, entry] : [entry]
  )
]
