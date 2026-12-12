import { app, net } from 'electron'
import { LATEST_RELEASE_API_URL, type ReleaseCheckEvent } from '../../shared/updates/release-check'
import { getMainE2EConfig } from '../startup/testing/e2e-config'
import { mainProcessState as state } from '../startup/main-process-state'
import { createReleaseCheckService, type ReleaseCheckService } from './release-check-service'

let service: ReleaseCheckService | null = null

function getReleaseCheckService(): ReleaseCheckService {
  service ??= createReleaseCheckService({
    currentVersion: app.getVersion(),
    // Anonymous read of the public releases API: no account, cookies or install id are sent.
    fetchLatest: () =>
      net.fetch(LATEST_RELEASE_API_URL, {
        credentials: 'omit',
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'Conidia' }
      }),
    notify: (result, userInitiated) => {
      const window = state.mainWindow
      if (window && !window.isDestroyed()) {
        const event: ReleaseCheckEvent = { result, userInitiated }
        window.webContents.send('ui:releaseCheck', event)
      }
    }
  })
  return service
}

/** Background checks run only in packaged builds, so development and test runs stay offline. */
export function startReleaseChecks(): void {
  if (!app.isPackaged || getMainE2EConfig().enabled) {
    return
  }
  getReleaseCheckService().start()
}

/** Help > Check for Updates: always answers, including in development builds. */
export function checkForUpdatesNow(): void {
  void getReleaseCheckService().check(true)
}
