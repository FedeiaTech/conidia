import React, { useMemo, useState } from 'react'
import { useAppStore } from '@/store/index'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { basename, dirname } from '@/lib/path'
import { STATUS_LABELS } from '../../../../../../shared/git/status/git-status-labels'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import { openUncommittedEntry } from '../../source-control/listing/open-uncommitted-entry'
import { FileExplorerDiffPreview } from './FileExplorerDiffPreview'

const NO_ENTRIES: readonly GitStatusEntry[] = []
const MAX_VISIBLE = 8

const COLOR_BY_STATUS: Record<string, string> = {
  added: 'var(--git-decoration-added, #3fb950)',
  untracked: 'var(--git-decoration-untracked, #3fb950)',
  modified: 'var(--git-decoration-modified, #d29922)',
  deleted: 'var(--git-decoration-deleted, #f85149)'
}

/** What this colony changed, one click from its diff: the review half of the right panel. */
export function FileExplorerChangesStrip({
  worktreeId,
  worktreePath
}: {
  worktreeId: string
  worktreePath: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const entries = useAppStore((s) => s.gitStatusByWorktree[worktreeId] ?? NO_ENTRIES)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  // The in-place preview reads the local checkout; remote hosts still open the diff tab.
  const local = useAppStore((s) => {
    const repoId = findWorktreeById(s, worktreeId)?.repoId
    const repo = s.repos.find((candidate) => candidate.id === repoId)
    return !repo?.connectionId && (!repo?.executionHostId || repo.executionHostId === 'local')
  })
  const unique = useMemo(() => {
    const seen = new Set<string>()
    return entries.filter((entry) => !seen.has(entry.path) && seen.add(entry.path))
  }, [entries])
  if (unique.length === 0) {
    return null
  }
  const selected = unique.find((entry) => entry.path === selectedPath) ?? null
  const openDiff = (entry: GitStatusEntry): void =>
    openUncommittedEntry(useAppStore.getState(), worktreeId, worktreePath, entry)
  return (
    <div
      data-explorer-changes=""
      className="flex max-h-[60%] min-h-0 shrink-0 flex-col border-t border-border"
    >
      <div className="flex items-center gap-2 px-2 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          {t('sidebar.explorer.changes', 'Changes')}
        </span>
        <span className="rounded-full bg-foreground/10 px-1.5 text-[10px] font-medium leading-4 tabular-nums text-muted-foreground">
          {unique.length}
        </span>
      </div>
      <ul className="max-h-40 overflow-y-auto scrollbar-sleek pb-1">
        {unique.slice(0, MAX_VISIBLE * 4).map((entry) => (
          <li key={entry.path}>
            <button
              type="button"
              className={cn(
                'flex w-full min-w-0 items-center gap-2 px-2 py-0.5 text-left text-xs hover:bg-accent/50',
                selected?.path === entry.path && 'bg-accent'
              )}
              title={entry.path}
              onClick={() => (local ? setSelectedPath(entry.path) : openDiff(entry))}
            >
              <span
                className="w-3 shrink-0 text-center text-[10px] font-semibold"
                style={{ color: COLOR_BY_STATUS[entry.status] }}
              >
                {STATUS_LABELS[entry.status]}
              </span>
              <span className="truncate">{basename(entry.path)}</span>
              <span className="ml-auto min-w-0 truncate text-[10px] text-muted-foreground">
                {dirname(entry.path) === '.' ? '' : dirname(entry.path)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {local && selected ? (
        <FileExplorerDiffPreview
          worktreePath={worktreePath}
          entry={selected}
          onOpen={() => openDiff(selected)}
        />
      ) : null}
    </div>
  )
}
