import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { RELEASES_PAGE_URL, type ReleaseCheckEvent } from '../../../../shared/updates/release-check'

/** The last version a notice was shown for, so an automatic check announces each release once. */
export const LAST_ANNOUNCED_RELEASE_KEY = 'conidia.releaseNotice.lastAnnouncedVersion'

function openReleases(): void {
  void window.api.shell.openUrl(RELEASES_PAGE_URL)
}

function readLastAnnounced(): string | null {
  try {
    return window.localStorage.getItem(LAST_ANNOUNCED_RELEASE_KEY)
  } catch {
    return null
  }
}

function rememberAnnounced(version: string): void {
  try {
    window.localStorage.setItem(LAST_ANNOUNCED_RELEASE_KEY, version)
  } catch {
    // Storage can be unavailable; the notice then simply shows again next time.
  }
}

export function showReleaseCheckNotice({ result, userInitiated }: ReleaseCheckEvent): void {
  const viewReleases = {
    label: translate('components.updates.viewReleases', 'View releases'),
    onClick: openReleases
  }
  if (result.kind === 'available') {
    if (!userInitiated && readLastAnnounced() === result.version) {
      return
    }
    rememberAnnounced(result.version)
    toast.info(
      translate('components.updates.available', 'Conidia {{version}} is available', {
        version: result.version
      }),
      {
        description: translate(
          'components.updates.availableDescription',
          'See what is new and download it from the releases page. Your settings and projects are kept when you install it.'
        ),
        action: viewReleases,
        duration: 15_000
      }
    )
    return
  }
  if (!userInitiated) {
    return
  }
  if (result.kind === 'up-to-date') {
    toast.success(
      translate('components.updates.upToDate', 'You are on the latest version ({{version}}).', {
        version: result.currentVersion
      })
    )
    return
  }
  toast.error(
    translate('components.updates.failed', 'Could not check for updates. Try again later.'),
    { action: viewReleases }
  )
}
