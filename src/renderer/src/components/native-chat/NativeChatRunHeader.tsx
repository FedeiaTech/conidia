import React, { useMemo } from 'react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import type { GitStatusEntry } from '../../../../shared/git/status/git-status-types'

type RunState = 'needs-you' | 'working' | 'ready'

const NO_ENTRIES: readonly GitStatusEntry[] = []

const PILL: Record<RunState, string> = {
  'needs-you': 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  working: 'bg-primary/15 text-primary',
  ready: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
}

const DOT: Record<RunState, string> = {
  'needs-you': 'bg-amber-500',
  working: 'bg-primary animate-pulse',
  ready: 'bg-emerald-500'
}

/** The run's state and what it changed, as chips over the transcript, so the chat reads like a run. */
export function NativeChatRunHeader({
  agentLabel,
  turnActive,
  awaitingInput,
  worktreeId
}: {
  agentLabel: string
  turnActive: boolean
  awaitingInput: boolean
  worktreeId?: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const entries = useAppStore((s) =>
    worktreeId ? (s.gitStatusByWorktree[worktreeId] ?? NO_ENTRIES) : NO_ENTRIES
  )
  const name = useAppStore((s) =>
    worktreeId ? (findWorktreeById(s, worktreeId)?.displayName ?? '') : ''
  )
  const branch = useAppStore((s) =>
    worktreeId ? (findWorktreeById(s, worktreeId)?.branch ?? '').split('refs/heads/').join('') : ''
  )
  const source = useAppStore((s) => {
    const repoId = worktreeId ? findWorktreeById(s, worktreeId)?.repoId : undefined
    return s.repos.find((candidate) => candidate.id === repoId)?.displayName ?? ''
  })
  const changed = useMemo(() => new Set(entries.map((entry) => entry.path)).size, [entries])
  const state: RunState = awaitingInput ? 'needs-you' : turnActive ? 'working' : 'ready'
  const label =
    state === 'needs-you'
      ? t('nativeChat.run.needsYou', 'Needs you')
      : state === 'working'
        ? t('nativeChat.run.working', 'Working')
        : t('nativeChat.run.ready', 'Ready to review')
  const chip = 'rounded-full border border-border bg-card px-2.5 py-0.5 text-muted-foreground'
  return (
    <div
      data-native-chat-run-header=""
      className="flex shrink-0 flex-col gap-1.5 border-b border-border/60 px-4 py-2 text-2xs"
    >
      {name ? (
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-muted-foreground">
            {[source, branch].filter(Boolean).join(' / ')}
          </span>
          <span className="truncate text-base font-bold tracking-tight text-foreground">
            {name}
          </span>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-[0.1em]',
            PILL[state]
          )}
        >
          <span className={cn('size-1.5 rounded-full', DOT[state])} aria-hidden />
          {label}
        </span>
        {changed > 0 ? (
          <span className={chip}>
            {changed} {t('nativeChat.run.filesChanged', 'files changed')}
          </span>
        ) : null}
        <span className="ml-auto truncate text-muted-foreground">{agentLabel}</span>
      </div>
    </div>
  )
}
