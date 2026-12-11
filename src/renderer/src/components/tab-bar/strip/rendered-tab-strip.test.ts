import { describe, expect, it } from 'vitest'
import type { TabBarItem } from '../model/tab-bar-item-model'
import type { DropIndicator } from './drop-indicator'
import {
  newTabButtonHideClassName,
  resolveRenderedTabStrip,
  stripSizeClassName
} from './rendered-tab-strip'

function item(id: string): TabBarItem {
  return {
    type: 'agent-session',
    id,
    unifiedTabId: id,
    isPinned: false,
    data: {
      id,
      entityId: id,
      groupId: 'group',
      worktreeId: 'wt-1',
      contentType: 'agent-session',
      label: id,
      customLabel: null,
      color: null,
      sortOrder: 0,
      createdAt: 0
    }
  }
}

function projection(
  ids: string[],
  indicators: [string, DropIndicator][] = []
): Parameters<typeof resolveRenderedTabStrip>[0]['itemProjection'] {
  return {
    orderedItems: ids.map(item),
    sortableIds: ids,
    dropIndicatorByVisibleId: new Map(indicators)
  }
}

function strip(ids: string[]): ReturnType<typeof resolveRenderedTabStrip> {
  return resolveRenderedTabStrip({ itemProjection: projection(ids), clientHostedBrowserRows: [] })
}

describe('resolveRenderedTabStrip', () => {
  it('renders every item in strip order and keeps its drop indicators', () => {
    const resolved = resolveRenderedTabStrip({
      itemProjection: projection(['a', 'b'], [['a', 'left']]),
      clientHostedBrowserRows: []
    })
    expect(resolved.sortableIds).toEqual(['a', 'b'])
    expect(resolved.stripHasTabs).toBe(true)
    expect([...resolved.dropIndicatorByVisibleId]).toEqual([['a', 'left']])
  })

  it('reports an empty strip when no tab is listed', () => {
    expect(strip([]).stripHasTabs).toBe(false)
  })
})

describe('newTabButtonHideClassName', () => {
  it('keeps "+" in an empty group', () => {
    expect(newTabButtonHideClassName(strip([]))).toBe('')
  })

  it('hides "+" before it would clip once the strip has tabs', () => {
    expect(newTabButtonHideClassName(strip(['a']))).toBe('@max-[86px]/tab-strip:hidden')
  })
})

describe('stripSizeClassName', () => {
  it('keeps a 40px floor only while the strip has tabs', () => {
    expect(stripSizeClassName(strip(['a']))).toBe('shrink min-w-10')
    expect(stripSizeClassName(strip([]))).toBe('shrink min-w-0')
  })
})
