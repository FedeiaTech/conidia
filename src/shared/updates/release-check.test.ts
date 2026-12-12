import { describe, expect, it } from 'vitest'
import { RELEASES_PAGE_URL, parseLatestRelease, resolveReleaseCheck } from './release-check'

const release = (overrides: Record<string, unknown> = {}) => ({
  tag_name: 'v0.2.0',
  html_url: 'https://github.com/FedeiaTech/conidia/releases/tag/v0.2.0',
  draft: false,
  prerelease: false,
  ...overrides
})

describe('parseLatestRelease', () => {
  it('reads the version without the leading v', () => {
    expect(parseLatestRelease(release())).toEqual({ version: '0.2.0' })
  })

  it('ignores drafts, prereleases and payloads without a valid version', () => {
    expect(parseLatestRelease(release({ draft: true }))).toBeNull()
    expect(parseLatestRelease(release({ prerelease: true }))).toBeNull()
    expect(parseLatestRelease(release({ tag_name: 'latest' }))).toBeNull()
    expect(parseLatestRelease({ message: 'Not Found' })).toBeNull()
    expect(parseLatestRelease(null)).toBeNull()
  })
})

describe('resolveReleaseCheck', () => {
  it('reports a newer release', () => {
    expect(resolveReleaseCheck('0.1.0', { version: '0.2.0' })).toEqual({
      kind: 'available',
      version: '0.2.0',
      releasesUrl: RELEASES_PAGE_URL
    })
  })

  it('reports up to date for the same or an older release, or no release yet', () => {
    expect(resolveReleaseCheck('0.2.0', { version: '0.2.0' })).toEqual({
      kind: 'up-to-date',
      currentVersion: '0.2.0'
    })
    expect(resolveReleaseCheck('0.3.0', { version: '0.2.0' }).kind).toBe('up-to-date')
    expect(resolveReleaseCheck('0.1.0', null).kind).toBe('up-to-date')
  })

  it('compares versions numerically, not as text', () => {
    expect(resolveReleaseCheck('0.9.0', { version: '0.10.0' }).kind).toBe('available')
  })
})
