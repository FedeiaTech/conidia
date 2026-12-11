import { ipcMain, Menu, screen, type BrowserWindow, type MenuItem } from 'electron'

/** Which top-level menu the in-window menu bar opened, and where its button sits (CSS pixels). */
export type AppMenuBarRect = { left: number; right: number; top: number; bottom: number }
export type AppMenuPopupRequest = {
  index: number
  x: number
  y: number
  /** Every menu-bar button's box (CSS pixels), so hovering a neighbour can switch menus. */
  rects?: AppMenuBarRect[]
}

const HOVER_POLL_MS = 40

const MENU_BAR_LABELS_CHANNEL = 'menu:bar-labels'

function isMenuBarEntry(item: MenuItem): boolean {
  return item.visible !== false && item.submenu !== undefined && item.submenu !== null
}

/** Top-level application menu titles, in order, without the `&` access-key markers. */
export function appMenuBarLabels(): string[] {
  const items = Menu.getApplicationMenu()?.items ?? []
  return items.filter(isMenuBarEntry).map((item) => item.label.replace(/&(?!&)/g, ''))
}

function isPopupRequest(value: unknown): value is AppMenuPopupRequest {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const { index, x, y } = value as Record<string, unknown>
  return (
    Number.isInteger(index) &&
    typeof x === 'number' &&
    Number.isFinite(x) &&
    typeof y === 'number' &&
    Number.isFinite(y)
  )
}

/** Opens one top-level menu under its menu-bar button, or the whole menu when no button is named. */
export function popupAppMenu(window: BrowserWindow, request?: unknown): void {
  const menu = Menu.getApplicationMenu()
  if (!menu || window.isDestroyed()) {
    return
  }
  if (isPopupRequest(request)) {
    const submenu = menu.items.filter(isMenuBarEntry)[request.index]?.submenu
    if (submenu) {
      // Renderer coordinates are CSS pixels; popup expects window DIPs, which differ by the zoom.
      const zoom = window.webContents.getZoomFactor()
      let switchTo = -1
      const rects = (Array.isArray(request.rects) ? request.rects : []).filter((rect) =>
        [rect?.left, rect?.right, rect?.top, rect?.bottom].every(Number.isFinite)
      )
      // A native popup swallows pointer events, so the cursor is polled to let a neighbour title take over.
      const timer = setInterval(() => {
        if (window.isDestroyed()) {
          return
        }
        const cursor = screen.getCursorScreenPoint()
        const bounds = window.getContentBounds()
        const px = (cursor.x - bounds.x) / zoom
        const py = (cursor.y - bounds.y) / zoom
        const hit = rects.findIndex(
          (rect) => px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom
        )
        if (hit !== -1 && hit !== request.index) {
          switchTo = hit
          submenu.closePopup(window)
        }
      }, HOVER_POLL_MS)
      submenu.popup({
        window,
        x: Math.round(request.x * zoom),
        y: Math.round(request.y * zoom),
        callback: () => {
          clearInterval(timer)
          const next = rects[switchTo]
          if (switchTo !== -1 && next && !window.isDestroyed()) {
            popupAppMenu(window, { index: switchTo, x: next.left, y: next.bottom, rects })
          }
        }
      })
      return
    }
  }
  menu.popup({ window })
}

let labelsChannelInstalled = false

/** The menu bar reads titles on demand, so a rebuilt (relabelled) menu needs no push. */
export function installAppMenuBarLabelsChannel(): void {
  if (labelsChannelInstalled) {
    return
  }
  labelsChannelInstalled = true
  ipcMain.handle(MENU_BAR_LABELS_CHANNEL, () => appMenuBarLabels())
}
