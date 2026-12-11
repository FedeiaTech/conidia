// "Reveal current" over the app's own state: the store.
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import {
  getIndexedAllWorktrees,
  getIndexedWorktreeMap
} from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { getKnownSidebarWorktreeById } from '@/components/sidebar/worktree-list/navigation/folder-reveal'
import { getActiveSidebarWorkspaceId } from '../../../../shared/workspace/identity/workspace-scope'
import {
  resolveSidebarRevealTarget,
  type SidebarRevealNoneReason,
  type SidebarRevealTarget
} from '../../../../shared/sidebar-list/sidebar-reveal-target'

function activeIsArchived(state: AppState, workspaceId: string): boolean {
  const worktreesByRepo = selectWorktreesByRepo(state)
  return (
    getKnownSidebarWorktreeById(
      workspaceId,
      getIndexedWorktreeMap(worktreesByRepo),
      selectFolderWorkspaces(state) ?? [],
      getIndexedAllWorktrees(worktreesByRepo),
      state.activeWorkspaceExecutionHostId
    )?.isArchived === true
  )
}

function targetFrom(state: AppState): SidebarRevealTarget {
  const activeWorkspaceId = getActiveSidebarWorkspaceId(
    state.activeWorkspaceKey,
    state.activeWorktreeId
  )
  return resolveSidebarRevealTarget({
    activeView: state.activeView,
    activeWorkspaceId,
    activeHostId: state.activeWorkspaceExecutionHostId ?? null,
    activeIsArchived: activeWorkspaceId ? activeIsArchived(state, activeWorkspaceId) : false
  })
}

/** What "Reveal current" points at right now, for a click or a command. */
export function readSidebarRevealTarget(): SidebarRevealTarget {
  return targetFrom(useAppStore.getState())
}

/** Why "Reveal current" has nothing to show, or null when it does. */
export function useSidebarRevealUnavailableReason(): SidebarRevealNoneReason | null {
  return useAppStore((state) => {
    const target = targetFrom(state)
    return target.section === 'none' ? target.reason : null
  })
}
