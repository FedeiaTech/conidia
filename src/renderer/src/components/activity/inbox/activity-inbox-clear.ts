// Clear for inbox rows: an agent row through its pane's cleared-at cutoff.
import { useAppStore } from '@/store'
import { planClearCompletedActivity } from '../thread-list/activity-clear-completed'
import type { ActivityInboxEntry } from './activity-inbox-entries'
import { isActivityInboxEntryClearable } from './activity-inbox-entry-state'

/** Clears the clearable rows among `entries`; returns how many it cleared. */
export function clearActivityInboxEntries(entries: readonly ActivityInboxEntry[]): number {
  const state = useAppStore.getState()
  const threads = entries.filter(isActivityInboxEntryClearable).map((entry) => entry.thread)
  // Entries were already judged clearable: a quiet ask is clearable here though "Clear completed" skips it.
  const plan = planClearCompletedActivity(threads, state, Date.now(), () => true)
  if (plan.clearedThreadCount === 0) {
    return 0
  }
  state.applyActivityClearedAt(plan.cutoffPatch)
  return plan.clearedThreadCount
}
