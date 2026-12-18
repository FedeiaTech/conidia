import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { RELEASES_PAGE_URL, type ReleaseCheckEvent } from '../../../../shared/updates/release-check'

/** The last version a notice was shown for, so an automatic check announces each release once. */
export const LAST_ANNOUNCED_RELEASE_KEY = 'conidia.releaseNotice.lastAnnouncedVersion'

function openReleases(): void {
  void window.api.shell.openUrl(RELEASES_PAGE_URL)
}

async function installUpdate(version: string): Promise<void> {
  const toastId = toast.loading(
    translate('components.updates.downloading', 'Downloading Conidia {{version}}…', { version })
  )
  const result = await window.api.updates.install()
  if (!result.ok) {
    toast.error(translate('components.updates.installFailed', 'Could not install the update.'), {
      id: toastId,
      description: result.error,
      action: {
        label: translate('components.updates.viewReleases', 'View releases'),
        onClick: openReleases
      }
    })
    return
  }
  if (result.status === 'up-to-date') {
    toast.dismiss(toastId)
    return
  }
  toast.success(
    translate(
      'components.updates.installing',
      'Installing the update. Conidia will reopen by itself.'
    ),
    { id: toastId }
  )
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
          'Install it now: Conidia closes, updates and opens again. Your settings and projects are kept.'
        ),
        action: {
          label: translate('components.updates.installNow', 'Install and restart'),
          onClick: () => void installUpdate(result.version)
        },
        cancel: viewReleases,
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
