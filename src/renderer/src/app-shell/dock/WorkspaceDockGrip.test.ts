import { describe, expect, it } from 'vitest'
import { dockSideForPointer } from './WorkspaceDockGrip'

describe('dockSideForPointer', () => {
  it('picks the half of the window the pointer is in', () => {
    expect(dockSideForPointer(100, 1000)).toBe('left')
    expect(dockSideForPointer(900, 1000)).toBe('right')
  })

  it('offers the bottom zone only to panels that can dock there', () => {
    expect(dockSideForPointer(100, 1000, 900, 1000, true)).toBe('bottom')
    expect(dockSideForPointer(100, 1000, 900, 1000, false)).toBe('left')
    expect(dockSideForPointer(100, 1000, 300, 1000, true)).toBe('left')
  })
})
