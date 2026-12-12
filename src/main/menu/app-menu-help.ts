import { BrowserWindow, app, dialog, shell } from 'electron'
import { SUPPORT_EMAIL } from '../../shared/support-email'
import { RELEASES_PAGE_URL } from '../../shared/updates/release-check'
import { translateMain } from '../i18n/main-i18n'

const PROJECT_URL = 'https://github.com/FedeiaTech/conidia'

/** Help menu: project links, support, release checks and, outside macOS, About. */
export function createAppHelpMenu(options: {
  isMac: boolean
  onCheckForUpdates: () => void
}): Electron.MenuItemConstructorOptions {
  const { isMac } = options
  return {
    label: translateMain('menu.help', 'Help'),
    submenu: [
      {
        label: translateMain('menu.documentation', 'Documentation'),
        click: () => void shell.openExternal(`${PROJECT_URL}#readme`)
      },
      {
        label: translateMain('menu.reportIssue', 'Report an Issue'),
        click: () => void shell.openExternal(`${PROJECT_URL}/issues`)
      },
      {
        label: translateMain('menu.contactSupport', 'Contact Support'),
        click: () => void shell.openExternal(`mailto:${SUPPORT_EMAIL}`)
      },
      { type: 'separator' },
      {
        label: translateMain('menu.checkForUpdates', 'Check for Updates…'),
        click: () => options.onCheckForUpdates()
      },
      {
        label: translateMain('menu.releaseNotes', 'Release Notes'),
        click: () => void shell.openExternal(RELEASES_PAGE_URL)
      },
      ...(isMac
        ? []
        : ([
            { type: 'separator' },
            {
              label: translateMain('menu.about', 'About Conidia'),
              click: (_item, window) => {
                const parent = window instanceof BrowserWindow ? window : undefined
                const messageOptions = {
                  type: 'info' as const,
                  title: 'Conidia',
                  message: `Conidia ${app.getVersion()}`,
                  detail: `by iaTech
${SUPPORT_EMAIL}
${PROJECT_URL}`
                }
                void (parent
                  ? dialog.showMessageBox(parent, messageOptions)
                  : dialog.showMessageBox(messageOptions))
              }
            }
          ] satisfies Electron.MenuItemConstructorOptions[]))
    ]
  }
}
