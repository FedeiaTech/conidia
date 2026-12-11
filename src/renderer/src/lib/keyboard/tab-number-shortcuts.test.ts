import { describe, expect, it } from 'vitest'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { resolveTabNumberShortcutTarget } from './tab-number-shortcuts'

const WORKTREE = 'wt-1'

function chatTab(id: string, entityId: string): Tab {
  return {
    id,
    entityId,
    groupId: 'group',
    worktreeId: WORKTREE,
    executionHostId: 'local',
    contentType: 'agent-session',
    label: id,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 0
  }
}

// Stored order holds two side chats ahead of Home, as after a restore or a newly opened tab.
const state = {
  activeView: 'terminal' as const,
  activeWorktreeId: WORKTREE,
  activeGroupIdByWorktree: { [WORKTREE]: 'group' },
  groupsByWorktree: {
    [WORKTREE]: [
      {
        id: 'group',
        worktreeId: WORKTREE,
        activeTabId: 'side-a',
        tabOrder: ['side-a', 'side-b', 'home']
      }
    ]
  },
  unifiedTabsByWorktree: {
    [WORKTREE]: [
      chatTab('side-a', 'side-a-chat'),
      chatTab('side-b', 'side-b-chat'),
      chatTab('home', 'home-chat')
    ]
  },
  repos: [],
  settings: null,
  worktreesByRepo: {}
}

describe('resolveTabNumberShortcutTarget', () => {
  it('counts tabs in their stored order', () => {
    expect(resolveTabNumberShortcutTarget(state, 0)?.id).toBe('side-a')
    expect(resolveTabNumberShortcutTarget(state, 2)?.id).toBe('home')
  })
})
