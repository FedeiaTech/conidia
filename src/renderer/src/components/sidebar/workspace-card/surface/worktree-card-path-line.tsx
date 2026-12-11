import React from 'react'

import { useAppStore } from '@/store'

export function WorktreeCardPathLine({ path }: { path: string }): React.JSX.Element | null {
  const enabled = useAppStore((s) => s.settings?.showWorkspacePathOnCards)
  if (!enabled || path.length === 0) {
    return null
  }
  return (
    <div
      data-worktree-card-path=""
      className="mt-0.5 line-clamp-2 min-w-0 break-all font-mono text-[10px] leading-3.5 text-muted-foreground"
      title={path}
    >
      {path}
    </div>
  )
}
