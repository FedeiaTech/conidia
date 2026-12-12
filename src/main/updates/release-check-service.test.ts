import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createReleaseCheckService } from './release-check-service'
import type { ReleaseCheckResult } from '../../shared/updates/release-check'

const latest = (tag: string) => ({ ok: true, status: 200, json: async () => ({ tag_name: tag }) })

describe('createReleaseCheckService', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('checks after the startup delay and again on each interval', async () => {
    const fetchLatest = vi.fn(async () => latest('v0.2.0'))
    const notify = vi.fn()
    const service = createReleaseCheckService({ currentVersion: '0.1.0', fetchLatest, notify })
    service.start()

    expect(fetchLatest).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchLatest).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'available', version: '0.2.0' }),
      false
    )

    await vi.advanceTimersByTimeAsync(12 * 60 * 60 * 1000)
    expect(fetchLatest).toHaveBeenCalledTimes(2)
    service.stop()
  })

  it('stays quiet when an automatic check finds nothing new or fails', async () => {
    const notify = vi.fn()
    const upToDate = createReleaseCheckService({
      currentVersion: '0.2.0',
      fetchLatest: async () => latest('v0.2.0'),
      notify
    })
    await upToDate.check(false)
    const failing = createReleaseCheckService({
      currentVersion: '0.2.0',
      fetchLatest: async () => {
        throw new Error('offline')
      },
      notify
    })
    await failing.check(false)
    expect(notify).not.toHaveBeenCalled()
  })

  it('always answers a check the user asked for', async () => {
    const results: ReleaseCheckResult[] = []
    const notify = (result: ReleaseCheckResult) => results.push(result)
    await createReleaseCheckService({
      currentVersion: '0.2.0',
      fetchLatest: async () => latest('v0.2.0'),
      notify
    }).check(true)
    await createReleaseCheckService({
      currentVersion: '0.2.0',
      fetchLatest: async () => ({ ok: false, status: 500, json: async () => ({}) }),
      notify
    }).check(true)
    // No release published yet: GitHub answers 404, which means up to date.
    await createReleaseCheckService({
      currentVersion: '0.1.0',
      fetchLatest: async () => ({ ok: false, status: 404, json: async () => ({}) }),
      notify
    }).check(true)
    expect(results.map((result) => result.kind)).toEqual(['up-to-date', 'failed', 'up-to-date'])
  })
})
