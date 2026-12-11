import React, { useEffect, useState } from 'react'
import { diffLines } from 'diff'
import { cn } from '@/lib/class-names'
import { basename } from '@/lib/path'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'

type PreviewLine = { kind: 'add' | 'del' | 'ctx'; text: string }
type Preview = { lines: PreviewLine[]; added: number; removed: number; truncated: boolean }

const MAX_LINES = 40
const CONTEXT = 1

function buildPreview(original: string, modified: string): Preview {
  const lines: PreviewLine[] = []
  let added = 0
  let removed = 0
  const parts = diffLines(original, modified)
  parts.forEach((part, index) => {
    const rows = part.value.split('\n')
    if (rows.at(-1) === '') {
      rows.pop()
    }
    if (part.added) {
      added += rows.length
      rows.forEach((text) => lines.push({ kind: 'add', text }))
    } else if (part.removed) {
      removed += rows.length
      rows.forEach((text) => lines.push({ kind: 'del', text }))
    } else {
      // Unchanged runs keep only the lines touching a change.
      const head = index === 0 ? [] : rows.slice(0, CONTEXT)
      const tail = index === parts.length - 1 ? [] : rows.slice(-CONTEXT)
      const kept = rows.length <= CONTEXT * 2 ? rows : [...head, ...tail]
      kept.forEach((text) => lines.push({ kind: 'ctx', text }))
    }
  })
  return { lines: lines.slice(0, MAX_LINES), added, removed, truncated: lines.length > MAX_LINES }
}

const LINE_STYLE: Record<PreviewLine['kind'], string> = {
  add: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  del: 'bg-red-500/15 text-red-700 dark:text-red-300',
  ctx: 'text-muted-foreground'
}
const MARK: Record<PreviewLine['kind'], string> = { add: '+', del: '-', ctx: ' ' }

/** The selected change's diff, read in place so reviewing never needs a second tab. */
export function FileExplorerDiffPreview({
  worktreePath,
  entry,
  onOpen
}: {
  worktreePath: string
  entry: GitStatusEntry
  onOpen: () => void
}): React.JSX.Element | null {
  const [preview, setPreview] = useState<Preview | null>(null)
  useEffect(() => {
    let live = true
    setPreview(null)
    window.api.git
      .diff({
        worktreePath,
        filePath: entry.path,
        staged: entry.area === 'staged',
        ...(entry.area === 'staged' && entry.status === 'renamed' ? { oldPath: entry.oldPath } : {})
      })
      .then((result) => {
        if (live && result.kind === 'text') {
          setPreview(buildPreview(result.originalContent, result.modifiedContent))
        }
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [worktreePath, entry])
  if (!preview) {
    return null
  }
  return (
    <div data-explorer-diff="" className="flex min-h-0 flex-col border-t border-border">
      <button
        type="button"
        className="flex h-8 shrink-0 items-center gap-2 bg-background px-3 text-left font-mono text-xs hover:bg-accent/40"
        onClick={onOpen}
        title={entry.path}
      >
        <span className="truncate font-medium">{basename(entry.path)}</span>
        <span className="ml-auto shrink-0 tabular-nums">
          <span className="text-emerald-600 dark:text-emerald-400">+{preview.added}</span>{' '}
          <span className="text-red-600 dark:text-red-400">-{preview.removed}</span>
        </span>
      </button>
      <div className="min-h-0 flex-1 overflow-auto py-1 font-mono text-[11px] leading-[1.7] scrollbar-sleek">
        {preview.lines.map((line, index) => (
          <div key={index} className={cn('whitespace-pre px-3', LINE_STYLE[line.kind])}>
            {MARK[line.kind]} {line.text}
          </div>
        ))}
        {preview.truncated ? <div className="px-3 text-muted-foreground">…</div> : null}
      </div>
    </div>
  )
}
