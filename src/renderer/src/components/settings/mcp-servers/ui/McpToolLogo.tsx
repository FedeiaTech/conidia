import React from 'react'
import { Wrench } from 'lucide-react'
import { McpAppBrandLogo } from './McpAppBrandLogo'
import { McpAppLogo } from './McpAppRow'
import { mcpAppLogoSource } from './mcp-app-logo-source'

/** A server's tile: its brand logo when one is known, else the generic tool icon. */
export function McpToolLogo({
  name,
  detail,
  size = 'md'
}: {
  /** The server's name, or an app's name or slug. */
  name: string
  /** The server's URL, whose host can name the app. */
  detail?: string
  /** lg: a server page's header. */
  size?: 'sm' | 'md' | 'lg'
}): React.JSX.Element {
  const source = mcpAppLogoSource(name, detail)
  if (source) {
    return <McpAppBrandLogo app={{ id: source.id }} size={size} />
  }
  return (
    <McpAppLogo
      plain
      size={size}
      icon={<Wrench className={size === 'sm' ? 'size-3' : size === 'lg' ? 'size-5' : 'size-4'} />}
    />
  )
}
