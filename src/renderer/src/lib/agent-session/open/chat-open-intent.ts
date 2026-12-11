import { useAppStore } from '@/store'
import type { StructuredSessionOpenSource } from '../../../../../shared/agent-session/view/open-structured-agent-session'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'

export type ChatOpenIntent = {
  moved: () => boolean
  navigate: <T>(action: () => T) => T
  stop: () => void
}

type OpenWatch = {
  key?: string
  users: number
  navigating: boolean
  unsubscribe?: () => void
}

let active: OpenWatch | undefined

export function historyChatOpenKey(
  source: StructuredSessionOpenSource,
  hostId: ExecutionHostId
): string | undefined {
  return source.kind === 'history'
    ? `${hostId}\0${source.structuredSession.workspaceId}\0${source.structuredSession.sessionId}`
    : undefined
}

function retire(watch: OpenWatch): void {
  if (active === watch) {
    active = undefined
    watch.unsubscribe?.()
  }
}

export function cancelPendingChatOpen(): void {
  if (active) {
    retire(active)
  }
}

/** A newer open or workspace navigation replaces the current intent. Duplicate opens share it. */
export function watchChatOpenIntent(key?: string): ChatOpenIntent {
  if (active && (key === undefined || active.key !== key)) {
    cancelPendingChatOpen()
  }
  const watch = (active ??= { key, users: 0, navigating: false })
  if (!watch.unsubscribe) {
    watch.unsubscribe = useAppStore.subscribe((state, previous) => {
      const workspace = state.activeWorktreeId
      const splitChanged =
        workspace !== null &&
        workspace === previous.activeWorktreeId &&
        state.activeView === 'terminal' &&
        previous.activeView === 'terminal' &&
        Boolean(previous.activeGroupIdByWorktree?.[workspace]) &&
        Boolean(state.activeGroupIdByWorktree?.[workspace]) &&
        state.activeGroupIdByWorktree[workspace] !== previous.activeGroupIdByWorktree[workspace] &&
        state.groupsByWorktree?.[workspace] === previous.groupsByWorktree?.[workspace]
      if (
        !watch.navigating &&
        (state.activeView !== previous.activeView ||
          state.activeWorktreeId !== previous.activeWorktreeId ||
          (state.activeWorkspaceKey ?? state.activeWorktreeId) !==
            (previous.activeWorkspaceKey ?? previous.activeWorktreeId) ||
          state.activeWorkspaceExecutionHostId !== previous.activeWorkspaceExecutionHostId ||
          state.activePendingCreationId !== previous.activePendingCreationId ||
          splitChanged)
      ) {
        retire(watch)
      }
    })
  }
  watch.users++
  let stopped = false
  return {
    moved: () => active !== watch,
    navigate: (action) => {
      watch.navigating = true
      try {
        return action()
      } finally {
        watch.navigating = false
      }
    },
    stop: () => {
      if (!stopped) {
        stopped = true
        if (--watch.users === 0) {
          retire(watch)
        }
      }
    }
  }
}
