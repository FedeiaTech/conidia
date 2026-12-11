import React from 'react'

import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import { selectWorktreeActivityStatus } from '../activity/use-worktree-activity-status'
import { attentionLaneOfActivity } from '../../../../../../shared/workspace-view/workspace-attention-lanes'

const DOT_BY_LANE = {
  'needs-you': 'bg-amber-500',
  working: 'bg-primary animate-pulse',
  ready: 'bg-emerald-500',
  idle: 'bg-muted-foreground/40'
} as const

/** One line saying in words what the colony is doing, so the list reads without opening anything. */
export function WorktreeCardStateLine({
  worktreeId
}: {
  worktreeId: string
}): React.JSX.Element | null {
  const status = useAppStore((state) => selectWorktreeActivityStatus(state, worktreeId))
  if (status === 'inactive' || status === 'active') {
    return null
  }
  const lane = attentionLaneOfActivity(status)
  return (
    <div
      data-worktree-card-state=""
      className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground"
    >
      <span className={cn('size-1.5 shrink-0 rounded-full', DOT_BY_LANE[lane])} aria-hidden />
      <span className="truncate">{getWorktreeStatusLabel(status)}</span>
    </div>
  )
}
