// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const toastMock = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  loading: vi.fn((_message: string) => 't1'),
  dismiss: vi.fn()
}))
vi.mock('sonner', () => ({ toast: toastMock }))

import { RELEASES_PAGE_URL } from '../../../../shared/updates/release-check'
import { LAST_ANNOUNCED_RELEASE_KEY, showReleaseCheckNotice } from './release-check-notice'

const available = { kind: 'available' as const, version: '0.2.0', releasesUrl: RELEASES_PAGE_URL }
const openUrl = vi.fn(async () => {})
const install = vi.fn()

describe('showReleaseCheckNotice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    Object.assign(window, { api: { shell: { openUrl }, updates: { install } } })
  })

  it('announces a new version once, with install and releases-page actions', () => {
    showReleaseCheckNotice({ result: available, userInitiated: false })
    showReleaseCheckNotice({ result: available, userInitiated: false })

    expect(toastMock.info).toHaveBeenCalledTimes(1)
    expect(toastMock.info.mock.calls[0][0]).toContain('0.2.0')
    expect(window.localStorage.getItem(LAST_ANNOUNCED_RELEASE_KEY)).toBe('0.2.0')
    toastMock.info.mock.calls[0][1].cancel.onClick()
    expect(openUrl).toHaveBeenCalledWith(RELEASES_PAGE_URL)
  })

  it('installs the update from the notice and reports progress', async () => {
    install.mockResolvedValue({ ok: true, status: 'installing', version: '0.2.0' })
    showReleaseCheckNotice({ result: available, userInitiated: false })
    await toastMock.info.mock.calls[0][1].action.onClick()
    await vi.waitFor(() => expect(toastMock.success).toHaveBeenCalledTimes(1))
    expect(install).toHaveBeenCalledOnce()
    expect(toastMock.loading.mock.calls[0][0]).toContain('0.2.0')
    expect(toastMock.success.mock.calls[0][1]).toEqual({ id: 't1' })
  })

  it('shows why an install failed and offers the releases page', async () => {
    install.mockResolvedValue({
      ok: false,
      error: 'The downloaded update is incomplete. Try again.'
    })
    showReleaseCheckNotice({ result: available, userInitiated: false })
    toastMock.info.mock.calls[0][1].action.onClick()
    await vi.waitFor(() => expect(toastMock.error).toHaveBeenCalledTimes(1))
    const options = toastMock.error.mock.calls[0][1]
    expect(options.id).toBe('t1')
    expect(options.description).toBe('The downloaded update is incomplete. Try again.')
    options.action.onClick()
    expect(openUrl).toHaveBeenCalledWith(RELEASES_PAGE_URL)
  })

  it('announces again when the user checks by hand', () => {
    showReleaseCheckNotice({ result: available, userInitiated: false })
    showReleaseCheckNotice({ result: available, userInitiated: true })
    expect(toastMock.info).toHaveBeenCalledTimes(2)
  })

  it('answers manual checks that find nothing new or fail, and stays silent otherwise', () => {
    const upToDate = { kind: 'up-to-date' as const, currentVersion: '0.1.0' }
    showReleaseCheckNotice({ result: upToDate, userInitiated: false })
    showReleaseCheckNotice({ result: { kind: 'failed' }, userInitiated: false })
    expect(toastMock.success).not.toHaveBeenCalled()
    expect(toastMock.error).not.toHaveBeenCalled()

    showReleaseCheckNotice({ result: upToDate, userInitiated: true })
    showReleaseCheckNotice({ result: { kind: 'failed' }, userInitiated: true })
    expect(toastMock.success.mock.calls[0][0]).toContain('0.1.0')
    expect(toastMock.error).toHaveBeenCalledTimes(1)
  })
})
