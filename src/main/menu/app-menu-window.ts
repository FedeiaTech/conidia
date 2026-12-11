import { BrowserWindow } from 'electron'
import { translateMain } from '../i18n/main-i18n'
import { labeledAppMenuRole } from './labeled-app-menu-role'

export function createAppWindowMenu(
  label: string,
  isMac: boolean
): Electron.MenuItemConstructorOptions {
  return {
    label,
    submenu: [
      {
        ...labeledAppMenuRole('minimize', 'menu.minimize', 'Minimize'),
        // Why: Electron's minimize role otherwise steals Ctrl+M from terminal apps.
        ...(isMac ? {} : { accelerator: '', registerAccelerator: false })
      },
      isMac
        ? labeledAppMenuRole('zoom', 'menu.zoom', 'Zoom')
        : {
            label: translateMain('menu.maximize', 'Maximize'),
            click: (_item, window) => {
              if (window instanceof BrowserWindow) {
                if (window.isMaximized()) {
                  window.unmaximize()
                } else {
                  window.maximize()
                }
              }
            }
          }
    ]
  }
}
