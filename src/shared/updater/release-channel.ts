import { isValidAppVersion } from '../app-lifecycle/identity/app-version'

export type ReleaseChannel = 'stable' | 'rc' | 'hourly' | 'adhoc'

export type DedicatedRepoChannel = 'hourly' | 'adhoc'

export type ReleaseBuild = {
  tag: string
  version: string
  channel: ReleaseChannel
  /** Null for missing/tag-repeated titles so the picker distinguishes workflow names from unnamed builds. */
  name: string | null
  publishedAt: string | null
  releaseUrl: string
  /** Platform installer, null when unpublished. */
  installerUrl: string | null
}

const HOURLY_VERSION = /^\d+\.\d+\.\d+-hourly\.\d{12}$/
const ADHOC_VERSION = /^\d+\.\d+\.\d+-adhoc\.\d{14}$/

export function getVersionChannel(version: string): ReleaseChannel | null {
  const normalized = version.replace(/^v/i, '')
  if (!isValidAppVersion(normalized)) {
    return null
  }
  if (HOURLY_VERSION.test(normalized)) {
    return 'hourly'
  }
  if (ADHOC_VERSION.test(normalized)) {
    return 'adhoc'
  }
  // The dev channels are tested first: they are prereleases too, so this catch-all would file them under rc.
  return normalized.includes('-') ? 'rc' : 'stable'
}
