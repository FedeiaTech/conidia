import { describe, expect, it } from 'vitest'
import { dockDropGhost, takesWindowEdge } from './dock-drop-ghost'

const viewport = { width: 1000, height: 800 }
const other = { left: 700, right: 1000 }
const base = { panelWidth: 300, bottomHeight: 250, other: null, outermost: false, viewport }

describe('dockDropGhost', () => {
  it('fills the window edge at the panel own size', () => {
    expect(dockDropGhost({ ...base, target: 'left' })).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 800
    })
    expect(dockDropGhost({ ...base, target: 'right' })).toMatchObject({ x: 700, width: 300 })
    expect(dockDropGhost({ ...base, target: 'bottom' })).toEqual({
      x: 0,
      y: 550,
      width: 1000,
      height: 250
    })
  })

  it('sits against the other panel unless it takes the window edge', () => {
    expect(dockDropGhost({ ...base, target: 'right', other })).toMatchObject({ x: 400 })
    expect(dockDropGhost({ ...base, target: 'right', other, outermost: true })).toMatchObject({
      x: 700
    })
  })
})

describe('takesWindowEdge', () => {
  it('goes outermost only near the window edge, within half the other panel', () => {
    expect(takesWindowEdge('right', 950, 1000, other)).toBe(true)
    expect(takesWindowEdge('right', 700, 1000, other)).toBe(false)
    expect(takesWindowEdge('left', 20, 1000, { left: 0, right: 300 })).toBe(true)
    expect(takesWindowEdge('left', 200, 1000, { left: 0, right: 300 })).toBe(false)
    expect(takesWindowEdge('right', 950, 1000, null)).toBe(false)
  })
})
