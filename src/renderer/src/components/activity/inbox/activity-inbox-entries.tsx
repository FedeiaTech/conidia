// One notification in the flat inbox: an agent that waits on you or finished a turn. Every row has one
// shape: avatar, who, when, what, and where.
import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import {
  activityThreadRowCopy,
  activityThreadStatusId,
  threadAgentStateLabel
} from '../threads/activity-thread-presentation'
import type { AgentPaneThread } from '../threads/activity-thread-types'
import { ActivityInboxRow } from './ActivityInboxRow'
import { useActivityInboxRowControls } from './ActivityInboxRowControls'

export type ActivityInboxEntry = {
  kind: 'agent'
  key: string
  at: number
  thread: AgentPaneThread
  ask: boolean
  /** Read rows stay listed, dimmed, until cleared. */
  read: boolean
  /** Blocked on you: it stays until answered, opened or not. */
  todo?: true
  /** Kept only because you opened it: its pane is closed, so there is nothing to open. */
  gone?: true
}

// Rows show one plain line; inline code and bold markers would otherwise print as literal characters.
const plainLine = (line: string): string => line.replace(/`|\*\*/g, '')

type EntryRowProps = {
  entry: ActivityInboxEntry
  selected: boolean
  /** Records the row you opened, before it opens: it stays listed and highlighted. */
  onOpened: (entry: ActivityInboxEntry) => void
  onOpenThread: (thread: AgentPaneThread) => void
}

function sameEntry(a: ActivityInboxEntry, b: ActivityInboxEntry): boolean {
  return (
    a === b ||
    (a.key === b.key &&
      a.at === b.at &&
      a.gone === b.gone &&
      a.read === b.read &&
      a.thread === b.thread &&
      a.ask === b.ask &&
      a.todo === b.todo)
  )
}

function sameEntryRowProps(prev: EntryRowProps, next: EntryRowProps): boolean {
  return (
    prev.selected === next.selected &&
    prev.onOpened === next.onOpened &&
    prev.onOpenThread === next.onOpenThread &&
    sameEntry(prev.entry, next.entry)
  )
}

export const ActivityInboxEntryRow = React.memo(function ActivityInboxEntryRow({
  entry,
  selected,
  onOpened,
  onOpenThread
}: EntryRowProps): React.JSX.Element {
  const { thread } = entry
  const t = useTranslate()
  const { taskTitle, statusLine, workspaceLabel } = activityThreadRowCopy(thread, t)
  const controls = useActivityInboxRowControls(entry)
  return (
    <ActivityInboxRow
      rowKey={entry.key}
      {...controls}
      avatar={<AgentTypeIcon agentType={thread.agentType} size={14} />}
      title={taskTitle}
      timestamp={thread.latestTimestamp}
      line={statusLine === null ? null : plainLine(statusLine)}
      contextIcon={<AgentStateDot state={activityThreadStatusId(thread)} size="sm" />}
      context={`${threadAgentStateLabel(thread, t)} · ${workspaceLabel}`}
      badge={entry.todo && !entry.gone ? t('activityInbox.toDo', 'To do') : undefined}
      selected={selected}
      onOpen={() => {
        onOpened(entry)
        // Its pane is closed: the row stays for you to see, but there is nothing to open.
        if (entry.gone) {
          return
        }
        onOpenThread(thread)
      }}
    />
  )
}, sameEntryRowProps)
