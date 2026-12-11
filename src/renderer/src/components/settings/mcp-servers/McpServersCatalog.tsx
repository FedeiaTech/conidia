// Add an MCP server's list: the catalog in one grid (the chips filter it), the host's own servers
// under "N added", and Custom server for anything else.
import React from 'react'
import { Link2 } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { McpAppBrandLogo } from '@/components/settings/mcp-servers/ui/McpAppBrandLogo'
import {
  McpAppCaption,
  McpAppGrid,
  McpAppLogo,
  McpAppRow,
  McpAppRowButton
} from '@/components/settings/mcp-servers/ui/McpAppRow'
import { McpManageButton } from '@/components/settings/mcp-servers/ui/McpAppRow'
import { McpToolLogo } from '@/components/settings/mcp-servers/ui/McpToolLogo'
import { matchesAppQuery } from '@/components/settings/mcp-servers/ui/mcp-app-query'
import type { AppsView } from '@/components/settings/mcp-servers/ui/McpAppsChips'
import { agentMcpAppUrlPlace } from '../../../../../shared/agent-tools/agent-mcp-apps'
import {
  MCP_SERVER_CATALOG_CATEGORIES,
  type McpServerCatalogCategory,
  type McpServerCatalogEntry
} from '../../../../../shared/mcp-servers/mcp-server-catalog'
import type { McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import { mcpServerLine, mcpServerTitle } from './mcp-server-words'

export type McpCatalogView = AppsView<McpServerCatalogCategory>

// GitHub and Linear are connectors on agents, with other lines there, so theirs are keyed apart.
export function mcpCatalogLine(entry: McpServerCatalogEntry, t: Translate): string {
  switch (entry.id) {
    case 'github':
      return t('settings.mcpServers.catalogLine.github', 'Issues, pull requests and code search')
    case 'linear':
      return t('settings.mcpServers.catalogLine.linear', 'Read and update issues and projects')
    default:
      return t(`agentTools.apps.line.${entry.id}`, entry.line)
  }
}

export function mcpCategoryName(category: McpServerCatalogCategory, t: Translate): string {
  switch (category) {
    case 'coding':
      return t('agentTools.apps.category.coding', 'Coding')
    case 'chat':
      return t('agentTools.apps.category.chat', 'Chat')
    case 'monitoring':
      return t('agentTools.apps.category.monitoring', 'Monitoring')
    case 'docs':
      return t('agentTools.apps.category.docs', 'Docs and projects')
    case 'more':
      return t('agentTools.apps.chip.more', 'More')
  }
}

/** The host's server an entry is on as, by its name, its address, or a filled URL template. */
export function mcpCatalogServer(
  entry: McpServerCatalogEntry,
  servers: readonly McpServerView[]
): McpServerView | undefined {
  const entryUrl = entry.url.replace(/\/$/, '')
  return servers.find(
    (server) =>
      server.name === entry.id ||
      server.detail === entry.url ||
      (!entry.variable &&
        server.transport === 'http' &&
        server.detail.replace(/\/$/, '') === entryUrl) ||
      (entry.variable !== undefined &&
        server.transport === 'http' &&
        agentMcpAppUrlPlace(entry, server.detail) !== null)
  )
}

export function McpServersCatalog({
  view,
  query,
  entries,
  servers,
  onAdd,
  onCustom,
  onManage,
  noMatch
}: {
  view: McpCatalogView
  query: string
  entries: readonly McpServerCatalogEntry[]
  servers: readonly McpServerView[]
  onAdd: (entry: McpServerCatalogEntry) => void
  onCustom: () => void
  onManage: (server: McpServerView) => void
  noMatch: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const entryRow = (entry: McpServerCatalogEntry): React.JSX.Element => {
    const server = mcpCatalogServer(entry, servers)
    return (
      <McpAppRow
        key={entry.id}
        logo={<McpAppBrandLogo app={entry} size="catalog" />}
        added={server !== undefined}
        name={entry.name}
        line={mcpCatalogLine(entry, t)}
        action={
          server ? (
            <McpManageButton name={entry.name} onClick={() => onManage(server)} />
          ) : (
            <McpAppRowButton onClick={() => onAdd(entry)}>
              {t('agentTools.apps.add', 'Add')}
            </McpAppRowButton>
          )
        }
      />
    )
  }
  const customName = t('settings.mcpServers.custom.title', 'Custom server')
  const customLine = t('settings.mcpServers.custom.line', 'A URL, a start command or a config')
  const customRow = (
    <McpAppRow
      key="custom"
      logo={<McpAppLogo plain icon={<Link2 className="size-5" />} size="catalog" />}
      name={customName}
      line={customLine}
      action={
        <McpAppRowButton onClick={onCustom}>{t('agentTools.apps.add', 'Add')}</McpAppRowButton>
      }
    />
  )
  const section = (title: string, rows: React.ReactNode[]): React.JSX.Element =>
    rows.length === 0 ? (
      <>{noMatch}</>
    ) : (
      <section aria-label={title}>
        <McpAppCaption title={title} count={rows.length} />
        <McpAppGrid>{rows}</McpAppGrid>
      </section>
    )

  if (view === 'mine') {
    const mine = servers.filter((server) =>
      matchesAppQuery(query, mcpServerTitle(server.name), mcpServerLine(server))
    )
    return section(
      t('agentTools.apps.addedCaption', 'Added'),
      mine.map((server) => (
        <McpAppRow
          key={server.id}
          logo={<McpToolLogo name={server.name} detail={server.detail} />}
          added
          name={mcpServerTitle(server.name)}
          line={mcpServerLine(server)}
          action={
            <McpManageButton name={mcpServerTitle(server.name)} onClick={() => onManage(server)} />
          }
        />
      ))
    )
  }
  if (view === 'custom') {
    return section(
      t('agentTools.apps.custom.name', 'Custom'),
      matchesAppQuery(query, customName, customLine) ? [customRow] : []
    )
  }
  const inView = entries.filter(
    (entry) =>
      (view === 'all' || entry.category === view) &&
      matchesAppQuery(query, entry.name, mcpCatalogLine(entry, t))
  )
  // One grid in category order: the chips do the grouping.
  const ordered = MCP_SERVER_CATALOG_CATEGORIES.flatMap((category) =>
    inView.filter((entry) => entry.category === category)
  )
  const rows = ordered.map(entryRow)
  if (view === 'all' && matchesAppQuery(query, customName, customLine) && query.trim() !== '') {
    rows.push(customRow)
  }
  return section(
    view === 'all' ? t('settings.mcpServers.catalog.caption', 'Servers') : mcpCategoryName(view, t),
    rows
  )
}
