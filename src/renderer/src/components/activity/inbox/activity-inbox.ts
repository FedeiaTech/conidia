// Activity as an inbox (app rail on): it lists what is addressed to you, requests only you can move and
// outcomes, read or not, until you clear them; never work that is merely running. Live progress stays on workspace cards.
import type { AppState } from '@/store/types'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { migrationUnsupportedToAgentStatusEntry } from '../../../../../shared/agent-status/presentation/migration-unsupported-agent-entry'
import {
  freshActivityLiveAgentState,
  isHistoricalActivityState
} from '../events/activity-event-state'
import { activityThreadStatusId } from '../threads/activity-thread-presentation'
import { agentVerdictDisplayMark } from '../../../../../shared/agent-status/lifecycle/agent-main-agent-verdict'
import type { AgentPaneThread } from '../threads/activity-thread-types'

const ASK_STATUSES: ReadonlySet<string> = new Set(['waiting', 'blocked', 'permission'])
const OUTCOME_STATUSES: ReadonlySet<string> = new Set(['done', 'failed', 'unconfirmed'])

export type ActivityInboxKind = 'ask' | 'outcome'

/**
 * Where a thread sits in the inbox: an ask waits on you; an outcome is a finished turn. Running, idle and stopped work
 * is never listed (null); its live progress stays on the workspace cards.
 */
export function activityInboxKind(thread: AgentPaneThread): ActivityInboxKind | null {
  if (isChildWorkerThread(thread)) {
    return null
  }
  if (thread.migrationUnsupportedPtyId !== undefined) {
    return 'ask'
  }
  const status = activityThreadStatusId(thread)
  if (ASK_STATUSES.has(status)) {
    // A wait whose agent went quiet stays listed once read, like any read row, until you clear it.
    return 'ask'
  }
  return OUTCOME_STATUSES.has(status) ? 'outcome' : null
}

/**
 * An agent blocked on you right now (a live question or permission ask, or a pane that must be restarted): a to-do,
 * like an access request. It stays listed, and lights the dot, until it is answered, read or not; Mark all read
 * leaves it alone. Only a wait whose agent went quiet is news that leaves once read.
 */
export function isActivityInboxToDo(thread: AgentPaneThread): boolean {
  if (thread.migrationUnsupportedPtyId !== undefined) {
    return !isChildWorkerThread(thread)
  }
  return (
    activityInboxKind(thread) === 'ask' &&
    (thread.currentAgentState === 'waiting' || thread.currentAgentState === 'blocked')
  )
}

/** A dispatched worker reports to its coordinator, not to you; its coordinator's row speaks for it. */
export function isChildWorkerEntry(
  entry: Pick<AgentStatusEntry, 'orchestration'> | null | undefined
): boolean {
  return entry?.orchestration !== undefined
}

function isChildWorkerThread(thread: AgentPaneThread): boolean {
  return (
    isChildWorkerEntry(thread.currentAgentEntry) ||
    isChildWorkerEntry(thread.paneEntry) ||
    isChildWorkerEntry(thread.latestEvent?.entry)
  )
}

/**
 * Whether one pane lights the dot, by the same rules the list's status and `activityInboxKind` use, so the dot
 * never lights for a row the list leaves out (or misses one it lists). Only the current turn counts.
 */
function paneAttention(
  entry: AgentStatusEntry,
  mutedAt: number,
  now: number
): ActivityInboxKind | 'failed' | null {
  const unread = entry.sessionBoundary !== true && mutedAt < entry.stateStartedAt
  const mark = agentVerdictDisplayMark(entry)
  const live = freshActivityLiveAgentState(entry, now)
  // A failed main agent outranks its still-live row: the list shows it as a Failed outcome.
  if (mark === 'failed') {
    return unread && (live !== null || isHistoricalActivityState(entry.state)) ? 'failed' : null
  }
  if (live === 'waiting' || live === 'blocked') {
    // An agent blocked on you is a to-do: it lights the dot until it is answered, read or not.
    return 'ask'
  }
  // A cancelled or replaced turn shows as Interrupted, which the list never lists.
  if (entry.state === 'done' && mark === 'interrupted') {
    return null
  }
  if (!isHistoricalActivityState(entry.state) || !unread) {
    return null
  }
  return entry.state === 'done' ? 'outcome' : 'ask'
}

type AgentAttentionSource = Pick<
  AppState,
  | 'agentStatusByPaneKey'
  | 'migrationUnsupportedByPtyId'
  | 'acknowledgedAgentsByPaneKey'
  | 'activityClearedAtByPaneKey'
> &
  Partial<Pick<AppState, 'ptyIdsByTabId' | 'runtimeAgentOrchestrationByPaneKey'>>

/**
 * Whether any agent waits on you or has an outcome you haven't read; stops at the first.
 */
export function hasActivityInboxAgentAttention(source: AgentAttentionSource, now: number): boolean {
  const { projection } = source.agentStatusByPaneKey
  const runtimeOrchestration = source.runtimeAgentOrchestrationByPaneKey
  for (const unsupported of Object.values(source.migrationUnsupportedByPtyId)) {
    // Only a pane with a workspace row has an Activity row to show it; child workers are never listed.
    const paneKey = migrationUnsupportedToAgentStatusEntry(unsupported)?.paneKey
    if (
      paneKey &&
      projection.rowWorktree(paneKey) &&
      !isChildWorkerEntry(source.agentStatusByPaneKey.get(paneKey)) &&
      runtimeOrchestration?.[paneKey] === undefined
    ) {
      return true
    }
  }
  for (const [paneKey, entry] of source.agentStatusByPaneKey.entries()) {
    // Panes with no workspace row have no Activity row to clear; child workers are never listed.
    const worktreeId = projection.rowWorktree(paneKey)
    if (!worktreeId || isChildWorkerEntry(entry) || runtimeOrchestration?.[paneKey] !== undefined) {
      continue
    }
    const mutedAt = Math.max(
      source.acknowledgedAgentsByPaneKey[paneKey] ?? 0,
      source.activityClearedAtByPaneKey?.[paneKey] ?? 0
    )
    const kind = paneAttention(entry, mutedAt, now)
    if (kind !== null) {
      return true
    }
  }
  return false
}
