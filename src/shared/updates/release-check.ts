import { compareAppVersions, isValidAppVersion } from '../app-lifecycle/identity/app-version'

/** Every published version with its notes; the update notice sends people here to download. */
export const RELEASES_PAGE_URL = 'https://github.com/FedeiaTech/conidia/releases'

/** Public GitHub API: the newest published release, excluding drafts and prereleases. */
export const LATEST_RELEASE_API_URL =
  'https://api.github.com/repos/FedeiaTech/conidia/releases/latest'

export type LatestRelease = { version: string }

export type ReleaseCheckResult =
  | { kind: 'available'; version: string; releasesUrl: string }
  | { kind: 'up-to-date'; currentVersion: string }
  | { kind: 'failed' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads GitHub's latest-release payload; anything that is not a stable, versioned release is ignored. */
export function parseLatestRelease(payload: unknown): LatestRelease | null {
  if (!isRecord(payload) || payload.draft === true || payload.prerelease === true) {
    return null
  }
  const tag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : ''
  const version = tag.replace(/^v/i, '')
  return isValidAppVersion(version) ? { version } : null
}

export function resolveReleaseCheck(
  currentVersion: string,
  latest: LatestRelease | null
): ReleaseCheckResult {
  if (latest && compareAppVersions(latest.version, currentVersion) > 0) {
    return { kind: 'available', version: latest.version, releasesUrl: RELEASES_PAGE_URL }
  }
  return { kind: 'up-to-date', currentVersion }
}

/** Pushed from main to the window; `userInitiated` checks always get a visible answer. */
export type ReleaseCheckEvent = { result: ReleaseCheckResult; userInitiated: boolean }
