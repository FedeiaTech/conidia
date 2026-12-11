import React, { useContext } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { McpAppLogoBadge } from './McpAppStepParts'

/** A coloured tile's mark colour and its hairline on a dark page; the white tile, with its hairline on a
 *  light page, otherwise. */
export function brandTileClass(tile: string | undefined): string {
  return tile
    ? 'text-brand-mark dark:outline-1 dark:-outline-offset-1 dark:outline-white/14'
    : 'bg-brand-mark text-brand-mark-foreground outline-1 -outline-offset-1 outline-black/8 dark:outline-0'
}

/**
 * Inside a connector list's row: every logo is its bare mark in one 20 px box, with no tile, so the rows' icons read
 * as one size.
 */
export const McpLogoBare = React.createContext(false)

/** A bare logo's box; see McpLogoBare. */
export const BARE_LOGO_BOX = 'flex size-5 shrink-0 items-center justify-center'

/** An app's mark on its tile: the colour its brand sits on (white unless LOGO_TILES says), plain icons on muted. */
export function McpAppLogo({
  logo,
  icon,
  plain = false,
  tile,
  size = 'md'
}: {
  /** A bundled brand mark's image. */
  logo?: string | null
  /** A Conidia connector's own icon. */
  icon?: React.ReactNode
  /** A muted tile for a generic icon (Add by URL). */
  plain?: boolean
  /** A bundled mark's tile colour from LOGO_TILES.brand; white without one. */
  tile?: string
  /** sm: a face in a stack; md: a connector row; catalog: Add apps' list rows; lg: a setup step's heading. */
  size?: 'sm' | 'md' | 'catalog' | 'lg'
}): React.JSX.Element {
  const bare = useContext(McpLogoBare)
  const image = icon || !logo ? undefined : logo
  if (bare) {
    return (
      <span className={cn(BARE_LOGO_BOX, plain ? 'text-muted-foreground' : 'text-foreground')}>
        {icon}
      </span>
    )
  }
  return (
    <span
      data-size={size}
      style={{ backgroundColor: tile }}
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg data-[size=catalog]:size-10 data-[size=lg]:size-11 data-[size=lg]:rounded-xl data-[size=md]:size-8 data-[size=sm]:size-5 data-[size=sm]:rounded',
        plain ? 'bg-muted text-muted-foreground' : brandTileClass(tile)
      )}
    >
      {icon ??
        (image ? (
          <img
            src={image}
            alt=""
            draggable={false}
            className={cn(
              'object-contain',
              size === 'lg' ? 'size-6.5' : size === 'sm' ? 'size-3.5' : 'size-5'
            )}
          />
        ) : null)}
    </span>
  )
}

/** One app in Add apps: its mark (with a check once it is added), name and one line, then its actions. */
export function McpAppRow({
  logo,
  added = false,
  name,
  tag,
  line,
  action
}: {
  logo: React.ReactNode
  added?: boolean
  name: string
  /** Muted after the name. */
  tag?: string
  line: string
  action: React.ReactNode
}): React.JSX.Element {
  return (
    <li className="@container/app-row flex h-15 min-w-0 items-center gap-3 rounded-lg px-2 transition-colors hover:bg-accent/40 has-[+li[data-github-recovery]]:col-span-full">
      <span className="relative shrink-0">
        {logo}
        {added ? <McpAppLogoBadge kind="added" size="sm" /> : null}
      </span>
      {/* A floor for the line, so a long action label (de) truncates before the line vanishes. */}
      <span className="min-w-24 flex-1">
        <span className="flex min-w-0 items-center gap-1.5 text-sm leading-[18px] font-medium">
          <span className="truncate" title={name}>
            {name}
          </span>
          {tag ? (
            <Badge variant="referenceLabel" className="max-w-[45%]">
              <span className="truncate" title={tag}>
                {tag}
              </span>
            </Badge>
          ) : null}
        </span>
        <span className="block truncate text-xs leading-4 text-muted-foreground" title={line}>
          {line}
        </span>
      </span>
      {action}
    </li>
  )
}

/** A row's pill action: Add, Manage, Set up. */
export function McpAppRowButton({
  variant = 'secondary-pill',
  ...props
}: React.ComponentProps<typeof Button>): React.JSX.Element {
  return <Button variant={variant} size="pill" {...props} />
}

/** Rows follow reading order across two columns when the list is wide enough. */
export function McpAppGrid({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <ul className="grid grid-cols-1 gap-x-4 gap-y-0.5 @min-[700px]:grid-cols-2">{children}</ul>
}

/** A list's caption, with its count and an optional action at its end. */
export function McpAppCaption({
  id,
  title,
  count,
  action
}: {
  id?: string
  title: string
  count?: number
  action?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-6 items-center justify-between gap-1.5 px-2 pt-4 pb-1 text-2xs text-muted-foreground">
      <h3 id={id} className="flex min-w-0 items-center gap-1.5 font-semibold">
        <span className="min-w-0 truncate" title={title}>
          {title}
        </span>
        {count !== undefined ? (
          <span className="shrink-0 font-medium tabular-nums">{count}</span>
        ) : null}
      </h3>
      {action}
    </div>
  )
}

/** A listed server's action once it is added: opens its page. */
export function McpManageButton({
  name,
  onClick
}: {
  name: string
  onClick: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <McpAppRowButton
      aria-label={t('settings.mcpServers.manageNamed', 'Manage {{name}}', { name })}
      onClick={onClick}
      className="min-w-0 shrink"
    >
      <span className="truncate">{t('settings.mcpServers.manage', 'Manage')}</span>
    </McpAppRowButton>
  )
}
