import { ShortcutKeyCombo } from '../../ui/ShortcutKeyCombo'
import type { ShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import logo from '../../../../../../resources/logo.svg'
import { useTranslate } from '@/i18n/use-translate'

export type LandingShortcutItem = {
  id: string
  shortcut: ShortcutKeyComboDetails
  action: string
}

export const LANDING_ACTION_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 bg-card border border-border text-foreground font-medium text-sm px-4 py-2 rounded-full cursor-pointer shadow-sm hover:border-primary/50 hover:text-primary transition-colors'

/** The spore floats in a soft teal halo instead of sitting in a dark tile. */
export function LandingBrand(): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <div className="conidia-landing-spore relative flex size-28 items-center justify-center">
        <span className="conidia-landing-ring" aria-hidden="true" />
        <span className="conidia-landing-ring conidia-landing-ring-late" aria-hidden="true" />
        {[0, 1, 2, 3, 4].map((n) => (
          <span
            key={n}
            className={`conidia-landing-mote conidia-landing-mote-${n}`}
            aria-hidden="true"
          />
        ))}
        <img
          src={logo}
          alt={t('auto.components.Landing.520304a067', 'Conidia logo')}
          className="conidia-landing-logo relative size-20"
        />
      </div>
      <h1 className="text-3xl font-light tracking-[0.18em] text-foreground lowercase">
        {t('auto.components.Landing.6ca6ff404e', 'CONIDIA')}
      </h1>
      <p className="-mt-2 text-xs tracking-wide text-primary/80">
        {t('landingBrand.tagline', 'Grow ideas in parallel.')}
      </p>
    </>
  )
}

export function LandingShortcutList({
  shortcuts
}: {
  shortcuts: readonly LandingShortcutItem[]
}): React.JSX.Element {
  return (
    <div className="mt-6 w-full max-w-xs space-y-2">
      {shortcuts.map((shortcut) => (
        <div key={shortcut.id} className="grid grid-cols-[1fr_auto] items-center gap-3">
          <span className="text-sm text-muted-foreground">{shortcut.action}</span>
          <ShortcutKeyCombo
            keys={shortcut.shortcut.keys}
            doubleTap={shortcut.shortcut.doubleTap}
            separatorClassName="mx-0.5 text-[10px] text-muted-foreground"
          />
        </div>
      ))}
    </div>
  )
}
