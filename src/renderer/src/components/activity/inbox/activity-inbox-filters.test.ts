import { describe, expect, it } from 'vitest'
import type { AgentPaneThread } from '../threads/activity-thread-types'
import type { ActivityInboxEntry } from './activity-inbox-entries'
import {
  matchesActivityInboxSearch,
  matchesActivityInboxStatusFilter
} from './activity-inbox-filters'

function makeAgentEntry(
  overrides: {
    state?: 'done' | 'waiting' | 'blocked'
    outcome?: 'success' | 'failure'
    paneTitle?: string
    responsePreview?: string
    branch?: string
    displayName?: string
    ask?: boolean
    todo?: true
    read?: boolean
  } = {}
): ActivityInboxEntry {
  const state = overrides.state ?? 'done'
  const paneEntry = {
    state,
    prompt: 'Check build logs',
    updatedAt: 1_000,
    stateStartedAt: 900,
    agentType: 'claude' as const,
    paneKey: 'tab-1:leaf-1',
    terminalTitle: 'claude',
    stateHistory: [],
    ...(overrides.outcome
      ? {
          mainAgent: {
            state: 'done' as const,
            outcome: overrides.outcome,
            stateStartedAt: 900
          }
        }
      : {})
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a partial fixture holding only the fields the filters read.
  const thread = {
    paneKey: 'tab-1:leaf-1',
    paneTitle: overrides.paneTitle ?? 'PR 55196 stable QA lead',
    worktree: {
      id: 'repo::wt',
      repoId: 'repo',
      path: '/tmp/wt',
      branch: overrides.branch ?? 'qa-pr-55196-mac-stable-qg',
      displayName: overrides.displayName ?? 'qa-pr-55196-mac-stable-qg'
    },
    repo: null,
    tab: { id: 'tab-1', title: overrides.paneTitle ?? 'PR 55196 stable QA lead' },
    agentType: 'claude' as const,
    currentAgentState: state === 'done' ? null : state,
    currentAgentEntry: state === 'done' ? null : paneEntry,
    paneEntry,
    responsePreview: overrides.responsePreview ?? 'The seeded chat is running on the Linux host.',
    latestTimestamp: 1_000,
    latestEvent: null,
    events: [],
    unread: !(overrides.read ?? false)
  } as unknown as AgentPaneThread

  return {
    kind: 'agent',
    key: 'agent:tab-1:leaf-1',
    at: 1_000,
    thread,
    ask: overrides.ask ?? false,
    read: overrides.read ?? false,
    ...(overrides.todo ? { todo: true } : {})
  }
}

describe('matchesActivityInboxStatusFilter', () => {
  it('matches all entries for "all"', () => {
    const done = makeAgentEntry({ state: 'done' })
    const failed = makeAgentEntry({ state: 'done', outcome: 'failure' })
    const waiting = makeAgentEntry({ state: 'waiting', ask: true, todo: true })
    expect(matchesActivityInboxStatusFilter(done, 'all')).toBe(true)
    expect(matchesActivityInboxStatusFilter(failed, 'all')).toBe(true)
    expect(matchesActivityInboxStatusFilter(waiting, 'all')).toBe(true)
  })

  it('distinguishes done, failed, and attention agent rows', () => {
    const done = makeAgentEntry({ state: 'done' })
    const failed = makeAgentEntry({ state: 'done', outcome: 'failure' })
    const waiting = makeAgentEntry({ state: 'waiting', ask: true, todo: true })

    expect(matchesActivityInboxStatusFilter(done, 'done')).toBe(true)
    expect(matchesActivityInboxStatusFilter(done, 'failed')).toBe(false)
    expect(matchesActivityInboxStatusFilter(done, 'attention')).toBe(false)

    expect(matchesActivityInboxStatusFilter(failed, 'failed')).toBe(true)
    expect(matchesActivityInboxStatusFilter(failed, 'done')).toBe(false)
    expect(matchesActivityInboxStatusFilter(failed, 'attention')).toBe(false)

    expect(matchesActivityInboxStatusFilter(waiting, 'attention')).toBe(true)
    expect(matchesActivityInboxStatusFilter(waiting, 'done')).toBe(false)
    expect(matchesActivityInboxStatusFilter(waiting, 'failed')).toBe(false)
  })
})

describe('matchesActivityInboxSearch', () => {
  it('matches case-insensitively across title, preview, and branch', () => {
    const entry = makeAgentEntry({
      paneTitle: 'PR 55196 stable QA lead',
      responsePreview: 'The seeded chat is running on the Linux host.',
      branch: 'qa-pr-55196-mac-stable-qg'
    })

    expect(matchesActivityInboxSearch(entry, '')).toBe(true)
    expect(matchesActivityInboxSearch(entry, '55196')).toBe(true)
    expect(matchesActivityInboxSearch(entry, 'linux host')).toBe(true)
    expect(matchesActivityInboxSearch(entry, 'mac-stable')).toBe(true)
    expect(matchesActivityInboxSearch(entry, 'unrelated-term')).toBe(false)
  })
})
