// Where the sidebar lists what is in front: a Projects row, or no row (and why).
// Derived on demand from state that already exists; nothing here is stored.
import type { ExecutionHostId } from '../execution-host/execution-host'

export type SidebarRevealNoneReason = 'no-workspace' | 'full-page-view' | 'archived'

export type SidebarRevealTarget =
  | { section: 'projects'; worktreeId: string; executionHostId: ExecutionHostId | null }
  | { section: 'none'; reason: SidebarRevealNoneReason }

export type SidebarRevealTargetInputs = {
  activeView: string
  /** The open workspace's sidebar id (`getActiveSidebarWorkspaceId`). */
  activeWorkspaceId: string | null
  activeHostId: ExecutionHostId | null
  /** The open workspace is archived. */
  activeIsArchived: boolean
}

/** What "Reveal current" points at, in order: the view, the workspace, its archive state. */
export function resolveSidebarRevealTarget(input: SidebarRevealTargetInputs): SidebarRevealTarget {
  if (input.activeView !== 'terminal') {
    return { section: 'none', reason: 'full-page-view' }
  }
  const workspaceId = input.activeWorkspaceId
  if (!workspaceId) {
    return { section: 'none', reason: 'no-workspace' }
  }
  if (input.activeIsArchived) {
    return { section: 'none', reason: 'archived' }
  }
  return { section: 'projects', worktreeId: workspaceId, executionHostId: input.activeHostId }
}

/** A stable string for a target, to tell whether what is in front moved. */
export function sidebarRevealTargetKey(target: SidebarRevealTarget): string {
  return target.section === 'projects'
    ? `projects:${target.executionHostId ?? ''}:${target.worktreeId}`
    : `none:${target.reason}`
}
