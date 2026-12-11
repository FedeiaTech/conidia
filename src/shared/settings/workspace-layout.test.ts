import { describe, expect, it } from 'vitest'
import {
  defaultDockSideForLayout,
  normalizeWorkspaceLayout,
  workspaceLayoutDetachesRail,
  workspaceLayoutShowsRail
} from './workspace-layout'

describe('workspace layout', () => {
  it('defaults to canvas and keeps known layouts', () => {
    expect(normalizeWorkspaceLayout(undefined)).toBe('canvas')
    expect(normalizeWorkspaceLayout('nope')).toBe('canvas')
    expect(normalizeWorkspaceLayout('dock')).toBe('dock')
    expect(normalizeWorkspaceLayout('classic')).toBe('classic')
  })

  it('shows the rail everywhere but classic, and lifts it out only in cockpit and dock', () => {
    expect(workspaceLayoutShowsRail('classic')).toBe(false)
    expect(workspaceLayoutShowsRail('canvas')).toBe(true)
    expect(workspaceLayoutDetachesRail('cockpit')).toBe(true)
    expect(workspaceLayoutDetachesRail('dock')).toBe(true)
    expect(workspaceLayoutDetachesRail('canvas')).toBe(false)
  })

  it('docks the workspace list right by default only in canvas', () => {
    expect(defaultDockSideForLayout('canvas')).toBe('left')
    expect(defaultDockSideForLayout('cockpit')).toBe('left')
  })
})
