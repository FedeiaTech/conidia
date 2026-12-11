import { describe, expect, it } from 'vitest'
import { dockedDeltaSign } from './workspace-dock'
import { dockSideForPointer } from './WorkspaceDockGrip'

describe('workspace dock', () => {
  it('keeps resize direction when docked left and flips it when docked right', () => {
    expect(dockedDeltaSign(1, 'left')).toBe(1)
    expect(dockedDeltaSign(-1, 'left')).toBe(-1)
    expect(dockedDeltaSign(1, 'right')).toBe(-1)
    expect(dockedDeltaSign(-1, 'right')).toBe(1)
  })

  it('docks to the half of the window the pointer is released over', () => {
    expect(dockSideForPointer(100, 1000)).toBe('left')
    expect(dockSideForPointer(499, 1000)).toBe('left')
    expect(dockSideForPointer(500, 1000)).toBe('right')
    expect(dockSideForPointer(950, 1000)).toBe('right')
  })
})
