import type { ActiveRightSidebarTab } from '../../../../../shared/ui-chrome/ui-chrome-types'

const TOP_ACTIVITY_BUTTON_WIDTH = 36
const TOP_ACTIVITY_MORE_BUTTON_WIDTH = 32

type TopActivityItem = {
  id: ActiveRightSidebarTab
}

export type TopActivityBarLayout<T> = {
  visibleItems: T[]
  overflowItems: T[]
}

/**
 * Which tabs fit beside the panel toggle. Tabs that don't fit go under More; the open tab always
 * stays in the bar. `availableWidth` is the strip's border box; `stripPadding` is its horizontal
 * padding; `reserveMore` holds room for a More button that holds tabs outside `items`.
 */
export function getTopActivityBarLayout<T extends TopActivityItem>(
  items: readonly T[],
  availableWidth: number | null,
  activeId: ActiveRightSidebarTab,
  stripPadding = 0,
  reserveMore = false
): TopActivityBarLayout<T> {
  if (!availableWidth || !Number.isFinite(availableWidth)) {
    return { visibleItems: [...items], overflowItems: [] }
  }
  const moreWidth = reserveMore ? TOP_ACTIVITY_MORE_BUTTON_WIDTH : 0
  const totalWidth = items.length * TOP_ACTIVITY_BUTTON_WIDTH
  if (totalWidth + stripPadding + moreWidth <= availableWidth) {
    return { visibleItems: [...items], overflowItems: [] }
  }

  // Hold the strip's padding, room for More and the open tab before filling the rest in order, so
  // pinning an open tab can't push the bar past its width.
  const visibleIds = new Set<ActiveRightSidebarTab>()
  let used = stripPadding + TOP_ACTIVITY_MORE_BUTTON_WIDTH
  if (items.some((item) => item.id === activeId)) {
    visibleIds.add(activeId)
    used += TOP_ACTIVITY_BUTTON_WIDTH
  }
  for (const item of items) {
    if (item.id === activeId) {
      continue
    }
    used += TOP_ACTIVITY_BUTTON_WIDTH
    if (used > availableWidth) {
      break
    }
    visibleIds.add(item.id)
  }
  if (visibleIds.size === 0 && items.length > 0) {
    visibleIds.add(items[0].id)
  }

  return {
    visibleItems: items.filter((item) => visibleIds.has(item.id)),
    overflowItems: items.filter((item) => !visibleIds.has(item.id))
  }
}
