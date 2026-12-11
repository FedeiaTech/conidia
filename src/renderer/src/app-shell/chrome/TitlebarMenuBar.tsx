import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'

/** Always-visible File/Edit/View/Window/Help bar; each title opens the real application submenu. */
export function TitlebarMenuBar(): React.JSX.Element | null {
  const t = useTranslate()
  const [labels, setLabels] = useState<string[]>([])
  const uiLanguage = useAppStore((s) => s.settings?.uiLanguage)

  const refresh = useCallback(() => {
    void window.api.ui
      .getMenuBarLabels()
      .then(setLabels)
      .catch(() => setLabels([]))
  }, [])

  useEffect(() => {
    refresh()
    // The menu is rebuilt on language and keybinding changes; re-read titles when the window returns.
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  useEffect(() => {
    // The main process rebuilds the menu after it loads the new catalog, so read titles again once it settles.
    const timers = [300, 1200].map((ms) => window.setTimeout(refresh, ms))
    return () => timers.forEach(window.clearTimeout)
  }, [uiLanguage, refresh])

  const open = (index: number) => (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const buttons = event.currentTarget.parentElement?.querySelectorAll('button') ?? []
    const rects = Array.from(buttons).map((button) => {
      const box = button.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
    })
    window.api.ui.popupMenu({ index, x: rect.left, y: rect.bottom, rects })
  }

  if (labels.length === 0) {
    return null
  }
  return (
    <nav className="titlebar-menu-bar" aria-label={t('menu.applicationMenu', 'Application menu')}>
      {labels.map((label, index) => (
        <button
          key={`${index}-${label}`}
          type="button"
          className="titlebar-menu-item"
          onClick={open(index)}
        >
          {label}
        </button>
      ))}
    </nav>
  )
}
