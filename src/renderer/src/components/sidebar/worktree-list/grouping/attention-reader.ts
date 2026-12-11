import { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { selectWorktreeActivityStatus } from '../../workspace-card/activity/use-worktree-activity-status'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type { SidebarAttentionReader } from '../../../../../../shared/sidebar-list/row-types'
import {
  attentionLaneOfActivity,
  type AttentionLane
} from '../../../../../../shared/workspace-view/workspace-attention-lanes'

const SEPARATOR = '|'
const PAIR = '='

/** One compact string per worktree set, so the store subscription only re-renders when a lane changes. */
function encodeLanes(state: AppState, worktrees: readonly Worktree[]): string {
  return worktrees
    .map(
      (worktree) =>
        `${worktree.id}${PAIR}${attentionLaneOfActivity(selectWorktreeActivityStatus(state, worktree.id))}`
    )
    .join(SEPARATOR)
}

function readerFromEncodedLanes(encoded: string): SidebarAttentionReader {
  const lanes = new Map<string, AttentionLane>()
  for (const entry of encoded.split(SEPARATOR)) {
    const at = entry.lastIndexOf(PAIR)
    if (at > 0) {
      lanes.set(entry.slice(0, at), entry.slice(at + 1) as AttentionLane)
    }
  }
  return (worktree) => lanes.get(worktree.id) ?? 'idle'
}

/** The lane reader for the window's live agent state; undefined unless the view needs it. */
export function useSidebarAttentionReader(
  worktrees: readonly Worktree[],
  enabled: boolean
): SidebarAttentionReader | undefined {
  const encoded = useAppStore((state) => (enabled ? encodeLanes(state, worktrees) : ''))
  return useMemo(() => (enabled ? readerFromEncodedLanes(encoded) : undefined), [enabled, encoded])
}

export function createSidebarAttentionReader(
  state: AppState,
  worktrees: readonly Worktree[]
): SidebarAttentionReader {
  return readerFromEncodedLanes(encodeLanes(state, worktrees))
}
