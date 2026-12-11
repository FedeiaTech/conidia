import { describe, expect, it } from 'vitest'
import type { Repo } from '../../repository/repo-types'
import type { Worktree } from '../../worktree/types'
import type { AttentionLane } from '../../workspace-view/workspace-attention-lanes'
import { attentionLaneOfActivity } from '../../workspace-view/workspace-attention-lanes'
import { planSidebarRows } from '../sidebar-row-plan'

const repo: Repo = { id: 'r', path: '/r', displayName: 'r', badgeColor: '#000', addedAt: 0 }
const worktree = (id: string): Worktree => ({
  id,
  repoId: 'r',
  path: `/w/${id}`,
  branch: `refs/heads/${id}`,
  head: 'h',
  isBare: false,
  isMainWorktree: false,
  displayName: id,
  comment: '',
  linkedIssue: null,
  linkedPR: null,
  linkedLinearIssue: null,
  isArchived: false,
  isUnread: false,
  isPinned: false,
  sortOrder: 0,
  lastActivityAt: 0
})

function headersAndWorktrees(lanes: Record<string, AttentionLane>) {
  const worktrees = Object.keys(lanes).map(worktree)
  const plan = planSidebarRows({
    groupBy: 'attention',
    sortBy: 'name',
    worktrees,
    repoMap: new Map([[repo.id, repo]]),
    repos: [repo],
    prGroupOf: () => 'in-progress',
    attentionOf: (entry) => lanes[entry.id] ?? 'idle',
    workspaceStatuses: [],
    projectOrderBy: 'manual',
    lineageById: {},
    worktreeMap: new Map(worktrees.map((entry) => [entry.id, entry])),
    nestLineage: false,
    projectGroups: [],
    placeholderRepoIds: new Set(),
    importedWorktreesByRepo: new Map(),
    newExternalWorktreesInboxByRepo: new Map(),
    pendingCreations: [],
    folderWorkspaces: [],
    defaultHostId: 'local',
    pinnedDisplayPolicy: 'single-location',
    filterRepoIds: []
  })
  return plan
}

describe('attention grouping', () => {
  it('orders lanes from most to least urgent and omits empty ones', () => {
    const plan = headersAndWorktrees({ a: 'idle', b: 'needs-you', c: 'ready', d: 'working' })
    const keys = JSON.stringify(plan)
    const order = ['attention:needs-you', 'attention:working', 'attention:ready', 'attention:idle']
    const positions = order.map((key) => keys.indexOf(key))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('drops a lane nobody is in', () => {
    const plan = headersAndWorktrees({ a: 'idle', b: 'ready' })
    expect(JSON.stringify(plan)).not.toContain('attention:needs-you')
  })

  it('maps agent states to what they need from the person', () => {
    expect(attentionLaneOfActivity('permission')).toBe('needs-you')
    expect(attentionLaneOfActivity('failed')).toBe('needs-you')
    expect(attentionLaneOfActivity('working')).toBe('working')
    expect(attentionLaneOfActivity('monitoring')).toBe('working')
    expect(attentionLaneOfActivity('done')).toBe('ready')
    expect(attentionLaneOfActivity('inactive')).toBe('idle')
    expect(attentionLaneOfActivity('active')).toBe('idle')
  })
})
