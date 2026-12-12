import { describe, expect, it } from 'vitest'
import type { ArtifactRecord } from '../../../../shared/artifacts/artifact-types'
import { colonyOptions, filterArtifacts, formatArtifactSize } from './artifact-filters'

function artifact(overrides: Partial<ArtifactRecord>): ArtifactRecord {
  return {
    id: 'a',
    name: 'report.md',
    fileName: 'report.md',
    kind: 'markdown',
    sizeBytes: 10,
    sourcePath: 'C:/repo/report.md',
    colonyId: 'wt-1',
    colonyName: 'fix-login',
    agent: 'claude',
    tags: [],
    savedAt: '2026-12-12T10:00:00.000Z',
    ...overrides
  }
}

const library = [
  artifact({ id: 'a' }),
  artifact({
    id: 'b',
    name: 'Landing.html',
    kind: 'html',
    colonyId: 'wt-2',
    colonyName: 'landing',
    tags: ['ui']
  }),
  artifact({ id: 'c', name: 'shot.png', kind: 'image', colonyId: null, colonyName: null })
]

describe('artifact filters', () => {
  it('matches the search against name, colony, agent and tags, ignoring case', () => {
    const ids = (query: string) =>
      filterArtifacts(library, { query, colonyId: 'all', kind: 'all' }).map((entry) => entry.id)
    expect(ids('LANDING')).toEqual(['b'])
    expect(ids('ui')).toEqual(['b'])
    expect(ids('claude')).toEqual(['a', 'b', 'c'])
    expect(ids('  ')).toEqual(['a', 'b', 'c'])
  })

  it('filters by colony, including files saved without one, and by kind', () => {
    expect(filterArtifacts(library, { query: '', colonyId: 'wt-2', kind: 'all' })).toHaveLength(1)
    expect(
      filterArtifacts(library, { query: '', colonyId: 'none', kind: 'all' }).map(
        (entry) => entry.id
      )
    ).toEqual(['c'])
    expect(
      filterArtifacts(library, { query: '', colonyId: 'all', kind: 'image' }).map(
        (entry) => entry.id
      )
    ).toEqual(['c'])
  })

  it('lists each colony once, sorted by name', () => {
    expect(colonyOptions([...library, artifact({ id: 'd' })])).toEqual([
      { id: 'wt-1', name: 'fix-login' },
      { id: 'wt-2', name: 'landing' }
    ])
  })

  it('formats sizes', () => {
    expect(formatArtifactSize(512)).toBe('512 B')
    expect(formatArtifactSize(2048)).toBe('2.0 KB')
    expect(formatArtifactSize(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})
