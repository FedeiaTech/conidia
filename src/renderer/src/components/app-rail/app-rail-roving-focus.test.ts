import { describe, expect, it } from 'vitest'
import { nextAppRailFocusIndex } from './app-rail-roving-focus'

describe('nextAppRailFocusIndex', () => {
  it('roves with up and down on the vertical rail', () => {
    expect(nextAppRailFocusIndex('ArrowDown', 2, 3)).toBe(0)
    expect(nextAppRailFocusIndex('ArrowUp', 0, 3)).toBe(2)
    expect(nextAppRailFocusIndex('ArrowRight', 0, 3)).toBeNull()
  })

  it('roves with left and right on the horizontal rail', () => {
    expect(nextAppRailFocusIndex('ArrowRight', 0, 3, 'horizontal')).toBe(1)
    expect(nextAppRailFocusIndex('ArrowLeft', 0, 3, 'horizontal')).toBe(2)
    expect(nextAppRailFocusIndex('ArrowDown', 0, 3, 'horizontal')).toBeNull()
    expect(nextAppRailFocusIndex('End', 0, 3, 'horizontal')).toBe(2)
  })
})
