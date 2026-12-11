// Activity with the app rail on: one flat list of notifications, newest first, like Slack's Activity. Read rows
// stay (dimmed) until you clear them; Unreads hides them. Never a monitor of what is running.
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { VirtualizedList } from '@/components/ui/virtualized-list'
import { getFocusedAgentPaneKeyForWorktree } from '@/components/sidebar/workspace-card/activity/focused-agent-row-highlight'
import type { ThreadReadFilter } from '../../../../../shared/agent-status/presentation/agents-view-thread-filters'
import { useAllAgentPaneThreads } from '../threads/use-agent-pane-threads'
import { useActivityThreadActionBindings } from '../thread-list/use-activity-thread-action-bindings'
import { withOpenedEntry } from './activity-inbox-opened'
import { agentEntriesOf, type AgentEntryCache } from './activity-inbox-agent-entries'
import { ActivityInboxEntryRow, type ActivityInboxEntry } from './activity-inbox-entries'
import { ActivityInboxEmpty } from './ActivityInboxEmpty'
import { ActivityInboxMarkAllRead } from './ActivityInboxMarkAllRead'
import { ActivityInboxToolbar } from './ActivityInboxToolbar'
import {
  filterActivityInboxEntries,
  type ActivityInboxStatusFilter
} from './activity-inbox-filters'
import { ActivityInboxRowHandlersContext } from './ActivityInboxRowControls'
import { useActivityInboxActions } from './use-activity-inbox-actions'
import { isActivityInboxEntryNews } from './activity-inbox-entry-state'
import {
  createActivityInboxSelection,
  useActivityInboxPickedKeys
} from './activity-inbox-selection'
import { useActivityInboxKeyboard } from './use-activity-inbox-keyboard'

const NO_KEYS: ReadonlySet<string> = new Set()
// Title, two body lines and the context line; rows measure themselves once mounted.
const ROW_HEIGHT_ESTIMATE_PX = 96

/**
 * Agents waiting on you and finished turns, in one list, newest first. Dispatched child workers never show.
 */
export default function ActivityInbox({
  actionsTarget,
  readFilter,
  setReadFilter
}: {
  actionsTarget?: HTMLElement | null
  readFilter: ThreadReadFilter
  setReadFilter: (filter: ThreadReadFilter) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { storeData, allThreads } = useAllAgentPaneThreads({ inbox: true })
  // The row you last opened from this list; kept listed and highlighted until you open another or leave.
  const [opened, setOpened] = useState<ActivityInboxEntry | null>(null)
  const openedKey = opened?.key ?? null
  const focusedPaneKey = useAppStore((s) =>
    s.activeView === 'terminal' && s.activeWorktreeId
      ? getFocusedAgentPaneKeyForWorktree(s, s.activeWorktreeId)
      : null
  )
  // One status change rebuilds one entry: unchanged threads keep their object, and so their cached entry.
  const [agentEntryCache] = useState<AgentEntryCache>(() => new WeakMap())
  const agentEntries = useMemo(
    () => agentEntriesOf(allThreads, agentEntryCache),
    [allThreads, agentEntryCache]
  )
  const entries = useMemo(
    () => withOpenedEntry(agentEntries, opened, allThreads).sort((a, b) => b.at - a.at),
    [agentEntries, opened, allThreads]
  )

  const unreadsOnly = readFilter === 'unread'
  const [statusFilter, setStatusFilter] = useState<ActivityInboxStatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const clearFilters = useCallback(() => {
    setStatusFilter('all')
    setSearchQuery('')
  }, [])
  // Rows read while Unreads is on stay, dimmed, until you flip it or leave Activity: none jumps away mid-read.
  const [keptWhileUnreadsOnly, setKeptWhileUnreadsOnly] = useState<ReadonlySet<string>>(NO_KEYS)
  const keepListed = useCallback(
    (keys: readonly string[]) => {
      if (!unreadsOnly || keys.length === 0) {
        return
      }
      setKeptWhileUnreadsOnly((previous) => new Set([...previous, ...keys]))
    },
    [unreadsOnly]
  )
  const setUnreadsOnly = useCallback(
    (on: boolean) => {
      setKeptWhileUnreadsOnly(NO_KEYS)
      setReadFilter(on ? 'unread' : 'all')
    },
    [setReadFilter]
  )
  const shownEntries = useMemo(
    () =>
      filterActivityInboxEntries(entries, {
        unreadsOnly,
        keptWhileUnreadsOnly,
        statusFilter,
        searchQuery
      }),
    [entries, unreadsOnly, keptWhileUnreadsOnly, statusFilter, searchQuery]
  )

  const [selection] = useState(createActivityInboxSelection)
  const pickableEntries = useMemo(
    () => shownEntries.filter(isActivityInboxEntryNews),
    [shownEntries]
  )
  useLayoutEffect(() => {
    selection.setPickable(pickableEntries.map((entry) => entry.key))
  }, [selection, pickableEntries])
  const pickedKeys = useActivityInboxPickedKeys(selection)

  const agentThreads = useMemo(() => agentEntries.map((entry) => entry.thread), [agentEntries])
  // To-dos are left alone: an agent blocked on you stays unread until you open it or answer it.
  const markAllReadThreads = useMemo(
    () => agentEntries.filter((entry) => !entry.todo).map((entry) => entry.thread),
    [agentEntries]
  )
  const threadActions = useActivityThreadActionBindings({
    visibleThreads: agentThreads,
    markAllReadThreads,
    acknowledgeAgents: storeData.acknowledgeAgents,
    unacknowledgeAgents: storeData.unacknowledgeAgents
  })
  // To-dos are left alone by Mark all read, so they never keep it enabled.
  const hasUnread = threadActions.hasUnreadThreads

  const actions = useActivityInboxActions({
    entries,
    shownEntries,
    threadActions,
    selection,
    keepListed,
    openedKey,
    setOpened
  })

  // An agent row follows the pane you have focused; until a focus lands, the row you opened keeps the highlight.
  const focusedKey = focusedPaneKey === null ? null : `agent:${focusedPaneKey}`
  const selectedKey = focusedKey ?? opened?.key ?? null

  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const attachScrollElement = useCallback((element: HTMLDivElement | null) => {
    scrollRef.current = element
    setScrollElement(element)
  }, [])
  const listRef = useRef<HTMLDivElement | null>(null)
  const orderedKeys = useMemo(() => shownEntries.map((entry) => entry.key), [shownEntries])
  const keyboard = useActivityInboxKeyboard({
    listRef,
    fallbackFocusRef: scrollRef,
    orderedKeys,
    onToggleRead: actions.toggleReadByKey,
    onClear: actions.clearByKey,
    onPick: actions.pickByKey,
    onDropPicks: actions.dropPicks,
    onMarkAllRead: actions.markAllRead
  })

  const hasRows = entries.length > 0
  const headerActions = actionsTarget
    ? createPortal(
        <ActivityInboxMarkAllRead disabled={!hasUnread} onMarkAllRead={actions.markAllRead} />,
        actionsTarget
      )
    : null

  const renderRow = useCallback(
    (entry: ActivityInboxEntry) => (
      <ActivityInboxEntryRow
        key={entry.key}
        entry={entry}
        selected={entry.key === selectedKey}
        onOpened={actions.openEntry}
        onOpenThread={threadActions.selectThread}
      />
    ),
    [selectedKey, actions.openEntry, threadActions.selectThread]
  )

  const bulk = useCallback(
    (action: Parameters<typeof actions.bulk>[0]) => {
      actions.bulk(action)
      // Clearing every row takes the toolbar with it: keep focus in Activity.
      requestAnimationFrame(() => {
        if (!document.activeElement || document.activeElement === document.body) {
          scrollRef.current?.focus({ preventScroll: true })
        }
      })
    },
    [actions]
  )
  const pickedEntries = pickableEntries.filter((entry) => pickedKeys.has(entry.key))
  const readCount = pickableEntries.filter((entry) => entry.read).length
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {headerActions}
      {hasRows ? (
        <ActivityInboxToolbar
          pickedCount={pickedEntries.length}
          pickableCount={pickableEntries.length}
          readCount={readCount}
          pickedHasRead={pickedEntries.some((entry) => entry.read)}
          pickedHasUnread={pickedEntries.some((entry) => !entry.read)}
          pickedHasClearable={actions.hasClearable(pickedEntries)}
          unreadsOnly={unreadsOnly}
          onUnreadsOnlyChange={setUnreadsOnly}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onPickAll={actions.pickAll}
          onPickPreset={actions.pickPreset}
          onBulk={bulk}
        />
      ) : null}
      <div
        ref={attachScrollElement}
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 pt-1.5 pb-2 outline-none scrollbar-sleek"
      >
        {shownEntries.length > 0 ? (
          <ActivityInboxRowHandlersContext.Provider value={actions.rowHandlers}>
            <div
              ref={listRef}
              role="list"
              aria-label={t('appRail.activity', 'Activity')}
              data-picking={pickedEntries.length > 0 ? 'true' : undefined}
              className="group/inbox"
              onKeyDown={keyboard.onKeyDown}
              onFocus={keyboard.onFocus}
            >
              <VirtualizedList
                rows={shownEntries}
                getRowKey={(entry) => entry.key}
                renderRow={renderRow}
                scrollElement={scrollElement}
                estimateRowHeightPx={ROW_HEIGHT_ESTIMATE_PX}
                activeRowKey={keyboard.focusedKey ?? undefined}
                revealActiveRowOnKeyChangeOnly
              />
            </div>
          </ActivityInboxRowHandlersContext.Provider>
        ) : (
          <ActivityInboxEmpty
            onClearFilters={
              statusFilter !== 'all' || searchQuery.trim().length > 0 ? clearFilters : undefined
            }
            onShowRead={unreadsOnly && hasRows ? () => setUnreadsOnly(false) : undefined}
          />
        )}
      </div>
    </div>
  )
}
