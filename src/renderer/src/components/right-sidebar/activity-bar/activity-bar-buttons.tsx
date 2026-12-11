import React, { Suspense, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import type {
  ActivityBarPosition,
  ActiveRightSidebarTab
} from '../../../../../shared/ui-chrome/ui-chrome-types'
import type { CheckStatus as CoarseCheckStatus } from '../../../../../shared/github/pull-requests/pull-request-types'
type CheckStatus = CoarseCheckStatus | 'cancelled'
import { cn } from '@/lib/class-names'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { RIGHT_SIDEBAR_HEADER_NO_DRAG_CLASS_NAME } from '../layout/right-sidebar-titlebar-drag-regions'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { activityItemAriaLabel, activityItemTooltip } from './activity-bar-item-names'

const LazyTopActivityOverflowMenuContent = lazyWithRetry(
  () =>
    import('./top-activity-overflow-menu-content').then((module) => ({
      default: module.TopActivityOverflowMenuContent
    })),
  { reloadKey: 'top-activity-overflow-menu-content' }
)

export type ActivityBarItem = {
  id: ActiveRightSidebarTab
  pluginKey?: string
  icon: React.ComponentType<{ size?: number; className?: string }>
  title: string
  accessibleTitle?: string
  shortcut: string
  /** When true, hidden for non-git (folder-mode) repos. */
  gitOnly?: boolean
  /** When true, shown only for folder workspaces. */
  folderOnly?: boolean
  /** When true, shown only for workspaces on an SSH host or a paired server. */
  remoteHostOnly?: boolean
  /** When true, shown only for a chat that has started workers, which the tab lists. */
  workersOnly?: boolean
  /** Host-owned health indicator; plugin content cannot style this chrome. */
  statusIndicator?: CheckStatus
}

export const ACTIVITY_BAR_STATUS_DOT_COLOR: Record<CheckStatus, string> = {
  success: 'bg-emerald-500',
  failure: 'bg-rose-500',
  pending: 'bg-amber-500',
  neutral: 'bg-muted-foreground',
  cancelled: 'bg-muted-foreground'
}

export function openKeyboardContextMenu(event: React.KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) {
    return
  }
  event.preventDefault()
  const rect = event.currentTarget.getBoundingClientRect()
  event.currentTarget.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: rect.left,
      clientY: rect.bottom
    })
  )
}

export function TopActivityOverflowMenu({
  items,
  activeTab,
  onSelect,
  checksStatus,
  arrangementItems,
  activityBarPosition,
  onChangeActivityBarPosition,
  stripItemIds
}: {
  arrangementItems: ActivityBarItem[]
  activityBarPosition: ActivityBarPosition
  onChangeActivityBarPosition: (position: ActivityBarPosition) => void
  stripItemIds?: ReadonlySet<string>
  items: ActivityBarItem[]
  activeTab: ActiveRightSidebarTab
  onSelect: (tab: ActiveRightSidebarTab, fromKeyboard: boolean) => void
  checksStatus?: CheckStatus | null
}): React.JSX.Element {
  const t = useTranslate()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const focusBeforeOpenRef = useRef<Element | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const hasOpenedMenu = useLatchedOpen(menuOpen)
  const holdsActiveTab = items.some((item) => item.id === activeTab)
  // A steady green "all checks passed" is not a flag; failing or running checks are.
  const hiddenChecksStatus =
    checksStatus &&
    checksStatus !== 'neutral' &&
    checksStatus !== 'success' &&
    items.some((item) => item.id === 'checks')
      ? checksStatus
      : null
  const hiddenItemStatus = items.some((item) => item.statusIndicator === 'failure')
    ? 'failure'
    : hiddenChecksStatus
  const moreTabsLabel = t(
    'auto.components.right.sidebar.activity.bar.buttons.1fd284e931',
    'More sidebar tabs'
  )

  return (
    <DropdownMenu
      open={menuOpen}
      onOpenChange={(open) => {
        if (open) {
          focusBeforeOpenRef.current = document.activeElement
        }
        setMenuOpen(open)
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          {...keepPaneFocusPressProps}
          data-activity-overflow-trigger=""
          data-holds-active-tab={holdsActiveTab ? '' : undefined}
          className={cn(
            'relative flex h-[36px] w-8 shrink-0 items-center justify-center transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
            holdsActiveTab ? 'text-foreground' : 'text-muted-foreground/60',
            RIGHT_SIDEBAR_HEADER_NO_DRAG_CLASS_NAME
          )}
          aria-label={
            hiddenItemStatus === 'failure'
              ? `${moreTabsLabel} — ${t('auto.components.right.sidebar.activityBar.error', 'Error')}`
              : hiddenItemStatus === 'cancelled'
                ? `${moreTabsLabel} — ${t('auto.components.editor.CheckRunDetailsPanel.91a4c7e2b0', 'Cancelled')}`
                : moreTabsLabel
          }
        >
          <MoreHorizontal size={16} />
          {hiddenItemStatus && (
            <div
              className={cn(
                'absolute top-[8px] right-[4px] size-[7px] rounded-full ring-1 ring-sidebar',
                ACTIVITY_BAR_STATUS_DOT_COLOR[hiddenItemStatus]
              )}
            />
          )}
        </button>
      </DropdownMenuTrigger>
      {hasOpenedMenu ? (
        <Suspense fallback={null}>
          <LazyTopActivityOverflowMenuContent
            items={items}
            activeTab={activeTab}
            onSelect={onSelect}
            checksStatus={checksStatus}
            arrangementItems={arrangementItems}
            activityBarPosition={activityBarPosition}
            onChangeActivityBarPosition={onChangeActivityBarPosition}
            stripItemIds={stripItemIds}
            triggerRef={triggerRef}
            focusBeforeOpenRef={focusBeforeOpenRef}
          />
        </Suspense>
      ) : null}
    </DropdownMenu>
  )
}

export function ActivityBarButton({
  item,
  active,
  onClick,
  layout,
  statusIndicator,
  buttonProps
}: {
  item: ActivityBarItem
  active: boolean
  onClick: (fromKeyboard: boolean) => void
  layout: 'top' | 'side'
  statusIndicator?: CheckStatus | null
  buttonProps?: React.ComponentPropsWithRef<'button'>
}): React.JSX.Element {
  const t = useTranslate()
  const [tooltipOpen, setTooltipOpen] = React.useState(false)
  React.useEffect(() => {
    const close = (): void => setTooltipOpen(false)
    document.addEventListener('contextmenu', close)
    return () => document.removeEventListener('contextmenu', close)
  }, [])
  const Icon = item.icon
  const isTop = layout === 'top'
  const effectiveStatus = item.statusIndicator ?? statusIndicator

  const button = (
    <button
      {...buttonProps}
      type="button"
      onKeyDown={(event) => {
        buttonProps?.onKeyDown?.(event)
        openKeyboardContextMenu(event)
      }}
      className={cn(
        'relative flex items-center justify-center transition-colors',
        RIGHT_SIDEBAR_HEADER_NO_DRAG_CLASS_NAME,
        'shrink-0 [&>svg]:transition-opacity',
        isTop ? 'h-[36px] w-9' : 'w-10 h-10',
        active
          ? 'text-foreground'
          : 'text-muted-foreground [&>svg]:opacity-60 hover:[&>svg]:opacity-100 forced-colors:[&>svg]:opacity-100'
      )}
      // Enter and Space fire click with detail 0.
      onClick={(event) => onClick(event.detail === 0)}
      {...keepPaneFocusPressProps}
      data-workspace-board-dismiss=""
      data-activity-plugin-key={item.pluginKey}
      aria-label={activityItemAriaLabel(item, effectiveStatus, t)}
      aria-current={active ? 'page' : undefined}
      data-activity-item-id={item.id}
    >
      <Icon size={isTop ? 16 : 18} />

      {effectiveStatus && effectiveStatus !== 'neutral' && (
        <div
          className={cn(
            'absolute rounded-full size-[7px] ring-1 ring-sidebar',
            isTop ? 'top-[8px] right-[5px]' : 'top-[7px] right-[7px]',
            ACTIVITY_BAR_STATUS_DOT_COLOR[effectiveStatus]
          )}
        />
      )}

      {active && isTop && (
        <div className="absolute bottom-0 left-[25%] right-[25%] h-[2px] bg-activity-bar-indicator rounded-t" />
      )}
      {active && !isTop && (
        <div className="absolute right-0 top-[25%] bottom-[25%] w-[2px] bg-activity-bar-indicator rounded-l" />
      )}
    </button>
  )

  return (
    <Tooltip open={tooltipOpen} onOpenChange={setTooltipOpen}>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side={isTop ? 'bottom' : 'left'} sideOffset={6}>
        {activityItemTooltip(item)}
      </TooltipContent>
    </Tooltip>
  )
}
