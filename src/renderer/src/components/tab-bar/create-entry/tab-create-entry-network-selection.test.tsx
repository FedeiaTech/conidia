// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ActiveOption } from './tab-create-entry-active-option'
import { useNetworkSafeTabEntrySelection } from './tab-create-entry-network-selection'

const chat = (id: string, label: string): ActiveOption => ({
  kind: 'agent',
  option: { agent: 'claude', aliases: [], label, id }
})

const select = (activeOptions: ActiveOption[], pinnedOptionId: string | null) =>
  renderHook(() =>
    useNetworkSafeTabEntrySelection({
      activeOptions,
      fileIndexFailed: false,
      fileIndexReady: true,
      forcedSearch: false,
      menuOpen: true,
      pinnedOptionId,
      query: 'chat'
    })
  ).result.current

describe('useNetworkSafeTabEntrySelection', () => {
  const home = chat('chat:claude', 'New Claude Chat')
  const codex = chat('chat:codex', 'New Codex Chat')

  it('keeps the agent the user picked', () => {
    expect(select([home, codex], 'chat:codex').selectedActiveOption).toBe(codex)
  })

  it('hands Enter to nothing when the picked agent drops out', () => {
    // Enter must not fall through to the first row, here another agent.
    const selection = select([home], 'chat:codex')
    expect(selection.activeSelectedIndex).toBeNull()
    expect(selection.selectedActiveOption).toBeUndefined()
  })

  it('ranks the first row when nothing was picked', () => {
    expect(select([home, codex], null).selectedActiveOption).toBe(home)
  })
})
