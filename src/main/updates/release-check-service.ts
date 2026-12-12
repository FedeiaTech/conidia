import {
  parseLatestRelease,
  resolveReleaseCheck,
  type ReleaseCheckResult
} from '../../shared/updates/release-check'

const STARTUP_DELAY_MS = 30_000
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000

export type LatestReleaseResponse = {
  ok: boolean
  status: number
  json: () => Promise<unknown>
}

export type ReleaseCheckServiceDeps = {
  currentVersion: string
  fetchLatest: () => Promise<LatestReleaseResponse>
  /** `userInitiated` is true for Help > Check for Updates, which always gets an answer. */
  notify: (result: ReleaseCheckResult, userInitiated: boolean) => void
}

export type ReleaseCheckService = {
  start: () => void
  stop: () => void
  check: (userInitiated: boolean) => Promise<void>
}

/**
 * Only tells people a newer version exists and where to get it; it never downloads or installs.
 * Installing a new version keeps the user data folder, so settings and projects carry over.
 */
export function createReleaseCheckService(deps: ReleaseCheckServiceDeps): ReleaseCheckService {
  let startupTimer: ReturnType<typeof setTimeout> | null = null
  let intervalTimer: ReturnType<typeof setInterval> | null = null

  async function fetchResult(): Promise<ReleaseCheckResult> {
    try {
      const response = await deps.fetchLatest()
      // GitHub answers 404 until the first release is published.
      if (response.status === 404) {
        return resolveReleaseCheck(deps.currentVersion, null)
      }
      if (!response.ok) {
        return { kind: 'failed' }
      }
      return resolveReleaseCheck(deps.currentVersion, parseLatestRelease(await response.json()))
    } catch {
      return { kind: 'failed' }
    }
  }

  async function check(userInitiated: boolean): Promise<void> {
    const result = await fetchResult()
    if (userInitiated || result.kind === 'available') {
      deps.notify(result, userInitiated)
    }
  }

  return {
    start() {
      if (startupTimer || intervalTimer) {
        return
      }
      startupTimer = setTimeout(() => {
        startupTimer = null
        void check(false)
        intervalTimer = setInterval(() => void check(false), CHECK_INTERVAL_MS)
      }, STARTUP_DELAY_MS)
    },
    stop() {
      if (startupTimer) {
        clearTimeout(startupTimer)
        startupTimer = null
      }
      if (intervalTimer) {
        clearInterval(intervalTimer)
        intervalTimer = null
      }
    },
    check
  }
}
