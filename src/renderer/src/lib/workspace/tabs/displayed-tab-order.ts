import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'

/**
 * `tabOrder` as the tab bar shows it, for shortcuts, drops and side closes: tabs the stored order
 * misses follow it, as the bar appends them.
 */
export function displayedTabOrder(tabOrder: string[], groupTabs: readonly Tab[]): string[] {
  const listed = new Set(tabOrder)
  const unlisted = groupTabs.filter((tab) => !listed.has(tab.id)).map((tab) => tab.id)
  return unlisted.length === 0 ? tabOrder : [...tabOrder, ...unlisted]
}
