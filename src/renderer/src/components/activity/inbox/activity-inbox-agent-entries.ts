// Agent rows of the inbox: every ask and finished turn, read or not, until cleared. Cleared turns never reach
// here (their events are cut off before threads are built); running and idle work is never listed.
import type { AgentPaneThread } from '../threads/activity-thread-types'
import { activityInboxKind, isActivityInboxToDo } from './activity-inbox'
import type { ActivityInboxEntry } from './activity-inbox-entries'

export type AgentEntry = ActivityInboxEntry
/** `null`: a thread that is not listed. */
export type AgentEntryCache = WeakMap<AgentPaneThread, AgentEntry | null>

function agentEntryOf(thread: AgentPaneThread): AgentEntry | null {
  const kind = activityInboxKind(thread)
  if (kind === null) {
    return null
  }
  // An agent blocked on you is a to-do: it stays until it is answered, read or not.
  const todo = isActivityInboxToDo(thread)
  return {
    kind: 'agent',
    key: `agent:${thread.paneKey}`,
    at: thread.latestTimestamp,
    thread,
    ask: kind === 'ask',
    read: !thread.unread,
    ...(todo ? { todo: true as const } : {})
  }
}

export function agentEntriesOf(
  threads: readonly AgentPaneThread[],
  cache: AgentEntryCache
): AgentEntry[] {
  const entries: AgentEntry[] = []
  for (const thread of threads) {
    let cached = cache.get(thread)
    if (cached === undefined) {
      cached = agentEntryOf(thread)
      cache.set(thread, cached)
    }
    if (cached) {
      entries.push(cached)
    }
  }
  return entries
}
