// What you can do to one inbox row. To-dos (an agent blocked on you) are answered, not read or cleared; a row
// kept only because you opened it (`gone`) has nothing left to mark.
import type { ActivityInboxEntry } from './activity-inbox-entries'

/** Read/unread, clear and select apply: news, not a to-do. */
export function isActivityInboxEntryNews(entry: ActivityInboxEntry): boolean {
  return !entry.todo && !entry.gone
}

export function isActivityInboxEntryUnread(entry: ActivityInboxEntry): boolean {
  return !entry.read
}

/** Shown under Unreads: a to-do always is, news only while unread. */
export function needsActivityInboxAttention(entry: ActivityInboxEntry): boolean {
  return entry.todo === true || !entry.read
}

/** A live agent turn (a failed main agent with subagents still running) keeps its row until it settles. */
export function isActivityInboxEntryClearable(entry: ActivityInboxEntry): boolean {
  return isActivityInboxEntryNews(entry) && entry.thread.currentAgentState === null
}
