import { app, ipcMain, net } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import {
  installLatestUpdate,
  launchInstallerDetached,
  writeInstallerFile
} from '../updates/update-installer'

export function registerUpdatesHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('updates:install', () =>
    installLatestUpdate({
      currentVersion: app.getVersion(),
      platform: process.platform,
      tempDir: app.getPath('temp'),
      fetch: (url) => net.fetch(url, { cache: 'no-store' }),
      writeInstaller: writeInstallerFile,
      launchInstaller: launchInstallerDetached,
      // Let the click's reply reach the window before the app starts closing.
      quit: () => setTimeout(() => app.quit(), 500)
    })
  )
}
