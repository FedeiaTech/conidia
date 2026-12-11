// @vitest-environment happy-dom
import type { ReactElement } from 'react'
import type { ActiveRightSidebarTab } from '../../../../../shared/ui-chrome/ui-chrome-types'
import { DndContext } from '@dnd-kit/core'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type { ActivityBarItem } from './activity-bar-buttons'
import { RightSidebarTopActivityBar } from './right-sidebar-top-activity-bar'

const explorer: ActivityBarItem = {
  id: 'explorer',
  title: 'Explorer',
  icon: () => null,
  shortcut: ''
}
const checks: ActivityBarItem = { id: 'checks', title: 'Checks', icon: () => null, shortcut: '' }
const plugin: ActivityBarItem = {
  id: 'plugin:test/panel',
  pluginKey: 'test',
  title: 'Plugin',
  icon: () => null,
  shortcut: ''
}
const items = [explorer, checks, plugin]

type BarProps = {
  visibleItems?: ActivityBarItem[]
  overflowItems?: ActivityBarItem[]
  hiddenActiveItem?: ActivityBarItem
  effectiveTab?: ActiveRightSidebarTab
  arrangementItems?: ActivityBarItem[]
}

function bar({
  visibleItems = items,
  overflowItems = [],
  hiddenActiveItem,
  effectiveTab = 'explorer',
  arrangementItems = items
}: BarProps): ReactElement {
  return (
    <DndContext>
      <RightSidebarTopActivityBar
        hasDesktopWindowChrome={false}
        topActivityStripRef={vi.fn()}
        topActivityLayout={{ visibleItems, overflowItems }}
        effectiveTab={effectiveTab}
        onSelectTab={vi.fn()}
        checksStatus={null}
        closeButton={null}
        activityBarPosition="top"
        onChangeActivityBarPosition={vi.fn()}
        arrangementItems={arrangementItems}
        hiddenActiveItem={hiddenActiveItem}
      />
    </DndContext>
  )
}

function isDisabled(element: HTMLElement): boolean {
  return element.getAttribute('aria-disabled') === 'true'
}

function openMenuOn(name: string): void {
  const button = screen.getByRole('button', { name })
  button.focus()
  fireEvent.keyDown(button, { key: 'F10', shiftKey: true })
}

beforeAll(async () => {
  await import('./activity-bar-position-menu')
})

beforeEach(() => {
  useAppStore.setState({
    activityBarOrder: [],
    activityBarHidden: [],
    rightSidebarEffectiveTab: null
  })
})

afterEach(() => {
  cleanup()
  useAppStore.setState({
    activityBarOrder: [],
    activityBarHidden: [],
    rightSidebarEffectiveTab: null
  })
})

it('moves a tab one slot left from its menu', async () => {
  render(bar({}))
  openMenuOn('Checks')
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Move left' }))
  expect(useAppStore.getState().activityBarOrder).toEqual([
    'checks',
    'explorer',
    'plugin:test/panel'
  ])
})

it('Reset clears the tab order and hidden plugins together', async () => {
  useAppStore.setState({
    activityBarOrder: ['explorer', 'plugin:test/panel', 'checks'],
    activityBarHidden: ['plugin:test/panel']
  })
  render(bar({ visibleItems: [explorer, checks] }))
  openMenuOn('Explorer')
  const reset = await screen.findByRole('menuitem', { name: 'Reset tab order' })
  expect(isDisabled(reset)).toBe(false)
  fireEvent.click(reset)
  const state = useAppStore.getState()
  expect(state.activityBarOrder).toEqual([])
  expect(state.activityBarHidden).toEqual([])
})

it('disables Reset when nothing is customized', async () => {
  render(bar({}))
  openMenuOn('Explorer')
  expect(isDisabled(await screen.findByRole('menuitem', { name: 'Reset tab order' }))).toBe(true)
})

it('disables Move left on the first strip tab and Move right on the last', async () => {
  render(bar({}))
  openMenuOn('Explorer')
  expect(isDisabled(await screen.findByRole('menuitem', { name: 'Move left' }))).toBe(true)
  expect(isDisabled(screen.getByRole('menuitem', { name: 'Move right' }))).toBe(false)
})

it('moves only among strip tabs when a tab is in More', async () => {
  // `checks` is under More, so Move right from `plugin` (the last strip tab) is disabled.
  render(
    bar({
      visibleItems: [explorer, plugin],
      overflowItems: [checks],
      arrangementItems: items
    })
  )
  openMenuOn('Plugin')
  expect(isDisabled(await screen.findByRole('menuitem', { name: 'Move right' }))).toBe(true)
})

it('shows an active More trigger while a hidden active plugin tab sits under it', () => {
  render(
    bar({
      visibleItems: [explorer, checks],
      overflowItems: [],
      hiddenActiveItem: plugin,
      effectiveTab: plugin.id
    })
  )
  const trigger = document.querySelector<HTMLElement>('[data-activity-overflow-trigger]')
  expect(trigger).not.toBeNull()
  expect(trigger?.hasAttribute('data-holds-active-tab')).toBe(true)
})

it('does not mark More active when the open tab is in the strip', () => {
  render(bar({ overflowItems: [checks], effectiveTab: 'explorer' }))
  const trigger = document.querySelector<HTMLElement>('[data-activity-overflow-trigger]')
  expect(trigger).not.toBeNull()
  expect(trigger?.hasAttribute('data-holds-active-tab')).toBe(false)
})

it('focuses the More trigger when hiding a plugin whose neighbour is under More', async () => {
  useAppStore.setState({ rightSidebarEffectiveTab: plugin.id })
  render(
    bar({
      visibleItems: [explorer, plugin],
      overflowItems: [checks],
      effectiveTab: plugin.id,
      arrangementItems: [explorer, plugin, checks]
    })
  )
  openMenuOn('Plugin')
  fireEvent.click(screen.getByRole('menuitem', { name: 'Hide' }))
  await waitFor(() =>
    expect(document.activeElement).toBe(document.querySelector('[data-activity-overflow-trigger]'))
  )
})

function builtIn(id: ActiveRightSidebarTab, title: string): ActivityBarItem {
  return { id, title, icon: () => null, shortcut: '' }
}

it('moves a strip tab without re-inserting tabs under More when nothing is saved', async () => {
  // Strip shows Explorer and Checks; Source Control, Ports, Vault and the plugin sit under More.
  const a = builtIn('explorer', 'Explorer')
  const b = builtIn('checks', 'Checks')
  const c = builtIn('source-control', 'Source Control')
  const d = builtIn('ports', 'Ports')
  const e = builtIn('vault', 'Agents')
  render(
    bar({
      visibleItems: [a, b],
      overflowItems: [c, d, e, plugin],
      arrangementItems: [a, b, c, d, e, plugin]
    })
  )
  openMenuOn('Checks')
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Move left' }))
  expect(useAppStore.getState().activityBarOrder).toEqual([
    'checks',
    'explorer',
    'source-control',
    'ports',
    'vault',
    'plugin:test/panel'
  ])
})

it('moves an active tab pinned into the strip without pushing a strip tab under More', async () => {
  // Explorer, Checks and Workspaces are shown; Source Control, Ports and Agents sit under More.
  const a = builtIn('explorer', 'Explorer')
  const b = builtIn('checks', 'Checks')
  const c = builtIn('source-control', 'Source Control')
  const d = builtIn('ports', 'Ports')
  const e = builtIn('vault', 'Agents')
  const f = builtIn('workspaces', 'Worktrees')
  render(
    bar({
      visibleItems: [a, b, f],
      overflowItems: [c, d, e],
      effectiveTab: 'workspaces',
      arrangementItems: [a, b, c, d, e, f]
    })
  )
  openMenuOn('Worktrees')
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Move left' }))
  expect(useAppStore.getState().activityBarOrder).toEqual([
    'explorer',
    'workspaces',
    'checks',
    'source-control',
    'ports',
    'vault'
  ])
})

it('offers no Move items for a tab under More in the top layout', async () => {
  const a = builtIn('explorer', 'Explorer')
  const b = builtIn('checks', 'Checks')
  const c = builtIn('vault', 'Agents')
  render(bar({ visibleItems: [a, b], overflowItems: [c], arrangementItems: [a, b, c] }))
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More sidebar tabs' }), {
    button: 0,
    pointerType: 'mouse',
    ctrlKey: false
  })
  fireEvent.contextMenu(await screen.findByRole('menuitem', { name: 'Agents' }), {
    clientX: 40,
    clientY: 20
  })
  expect(screen.queryByRole('menuitem', { name: 'Move left' })).toBeNull()
  expect(screen.queryByRole('menuitem', { name: 'Move right' })).toBeNull()
})

it('moves a strip tab past a pinned active tab without pushing the pinned tab under More', async () => {
  const a = builtIn('explorer', 'Explorer')
  const b = builtIn('checks', 'Checks')
  const c = builtIn('source-control', 'Source Control')
  const d = builtIn('ports', 'Ports')
  const e = builtIn('vault', 'Agents')
  const f = builtIn('workspaces', 'Worktrees')
  render(
    bar({
      visibleItems: [a, b, f],
      overflowItems: [c, d, e],
      effectiveTab: 'workspaces',
      arrangementItems: [a, b, c, d, e, f]
    })
  )
  openMenuOn('Checks')
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Move right' }))
  expect(useAppStore.getState().activityBarOrder).toEqual([
    'explorer',
    'workspaces',
    'checks',
    'source-control',
    'ports',
    'vault'
  ])
})
