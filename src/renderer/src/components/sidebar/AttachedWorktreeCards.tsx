import React from 'react'
import WorktreeCard from '@/components/sidebar/workspace-card/surface/WorktreeCard'
import { stopNestedWorktreeCardBubble } from '@/components/sidebar/worktree-list/rows/header-event-guards'
import {
  getLineageChildrenInlineStyle,
  LINEAGE_CHILDREN_INLINE_OFFSET
} from '@/components/sidebar/worktree-list/rows/indentation'
import { useAppStore } from '@/store'
import type { Worktree } from '../../../../shared/worktree/types'
import { isActiveSidebarWorkspace } from '../../../../shared/sidebar-list/selection/active-workspace'
import { getWorktreeLineageGroupKey } from '../../../../shared/sidebar-list/sections/group-keys'
import { getActiveSidebarWorkspaceId } from '../../../../shared/workspace/identity/workspace-scope'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'

const CHILDREN_INLINE_STYLE = getLineageChildrenInlineStyle(LINEAGE_CHILDREN_INLINE_OFFSET)

/** Worktree cards attached to a folder workspace, each with its own child worktrees folded beneath it. */
export function AttachedWorktreeCards({
  roots,
  lineageChildrenByParentIdentity,
  showProjectName = false,
  affiliateListMode = false,
  onOpen
}: {
  roots: readonly Worktree[]
  lineageChildrenByParentIdentity: ReadonlyMap<string, Worktree[]>
  /** Names the card's project, for a list that mixes projects. */
  showProjectName?: boolean
  /** The flat card style of a panel, not the sidebar's. */
  affiliateListMode?: boolean
  /** Runs when a card is opened, as a sidebar card closes the workspace board. */
  onOpen?: () => void
}): React.JSX.Element {
  // Full-page Tasks/Activity views have no selected workspace card, as in the workspace list.
  const activeWorktreeId = useAppStore((s) =>
    s.activeView === 'tasks' || s.activeView === 'activity'
      ? null
      : getActiveSidebarWorkspaceId(s.activeWorkspaceKey, s.activeWorktreeId)
  )
  const activeHostId = useAppStore((s) => s.activeWorkspaceExecutionHostId ?? null)
  const repos = useAppStore((s) => s.repos)
  const collapsedGroups = useAppStore((s) => s.collapsedGroups)
  const toggleCollapsedGroup = useAppStore((s) => s.toggleCollapsedGroup)

  const isActive = (worktree: Worktree) =>
    isActiveSidebarWorkspace(worktree, { worktreeId: activeWorktreeId, hostId: activeHostId })
  const lineageToggle = (groupKey: string) => (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    toggleCollapsedGroup(groupKey)
  }

  const repoById = new Map(repos.map((repo) => [repo.id, repo]))
  const ancestors = new Set<string>()
  const childrenOf = (line: Worktree) =>
    (lineageChildrenByParentIdentity.get(getWorktreeHostIdentity(line)) ?? []).filter(
      (child) => !ancestors.has(getWorktreeHostIdentity(child))
    )
  const renderCard = (worktree: Worktree): React.JSX.Element => {
    const identity = getWorktreeHostIdentity(worktree)
    ancestors.add(identity)
    const children = childrenOf(worktree)
    const groupKey = getWorktreeLineageGroupKey(worktree)
    const collapsed = collapsedGroups.has(groupKey)
    const hasChildren = children.length > 0
    const card = (
      <WorktreeCard
        key={worktree.id}
        worktree={worktree}
        repo={repoById.get(worktree.repoId)}
        isActive={isActive(worktree)}
        isActiveSurface={!affiliateListMode && isActive(worktree)}
        onWorktreeCardClick={onOpen}
        hideRepoBadge={false}
        showProjectName={showProjectName}
        nativeDragEnabled={false}
        // A regular nested child row's geometry, so a selected row's glyph clears its border.
        flushSurface
        contentIndent={0}
        affiliateListMode={affiliateListMode}
        lineageChildCount={children.length}
        lineageCollapsed={collapsed}
        lineageChildren={
          hasChildren && !collapsed
            ? children.map((child) => (
                <div
                  key={child.id}
                  onClick={stopNestedWorktreeCardBubble}
                  onDoubleClick={stopNestedWorktreeCardBubble}
                  onDragStart={stopNestedWorktreeCardBubble}
                >
                  {renderCard(child)}
                </div>
              ))
            : undefined
        }
        lineageChildrenStyle={hasChildren ? CHILDREN_INLINE_STYLE : undefined}
        onLineageToggle={hasChildren ? lineageToggle(groupKey) : undefined}
      />
    )
    ancestors.delete(identity)
    return card
  }

  return <>{roots.map((worktree) => renderCard(worktree))}</>
}
