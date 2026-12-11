import type { DropIndicator } from './drop-indicator'
import type { TabBarItem } from '../model/tab-bar-item-model'
import type { TabBarItemProjection } from '../model/use-tab-bar-item-projection'
import type { ClientHostedBrowserRow } from '../../../../../shared/browser/client-hosting/client-hosted-browser-rows'

export type RenderedTabStrip = {
  /** Rendered items, in strip order. */
  orderedItems: TabBarItem[]
  /** The strip's sortable ids. */
  sortableIds: string[]
  dropIndicatorByVisibleId: Map<string, DropIndicator>
  clientHostedBrowserRows: readonly ClientHostedBrowserRow[]
  /** Whether the strip lists any tab at all. */
  stripHasTabs: boolean
}

export function resolveRenderedTabStrip({
  itemProjection,
  clientHostedBrowserRows
}: {
  itemProjection: Pick<
    TabBarItemProjection,
    'orderedItems' | 'sortableIds' | 'dropIndicatorByVisibleId'
  >
  clientHostedBrowserRows: readonly ClientHostedBrowserRow[]
}): RenderedTabStrip {
  const { orderedItems } = itemProjection
  return {
    orderedItems,
    sortableIds: itemProjection.sortableIds,
    dropIndicatorByVisibleId: itemProjection.dropIndicatorByVisibleId,
    clientHostedBrowserRows,
    stripHasTabs: orderedItems.length + clientHostedBrowserRows.length > 0
  }
}

/**
 * Below 86px (40 tab floor + 36 "+" + 8 action padding + 2 sub-pixel slack) "+" would only clip; hide it whole so Tab
 * never lands on it. Empty groups keep it.
 */
export function newTabButtonHideClassName(strip: RenderedTabStrip): string {
  return strip.stripHasTabs ? '@max-[86px]/tab-strip:hidden' : ''
}

/** The scrolling strip gives way to its 40px floor before the "+" does. */
export function stripSizeClassName(strip: RenderedTabStrip): string {
  return `shrink ${strip.stripHasTabs ? 'min-w-10' : 'min-w-0'}`
}
