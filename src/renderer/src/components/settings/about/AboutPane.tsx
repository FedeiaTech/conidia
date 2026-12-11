import { useEffect, useState } from 'react'
import type React from 'react'

import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { getAboutPaneSearchEntries } from './about-search'
import { useTranslate } from '@/i18n/use-translate'
import logo from '../../../../../../resources/logo.svg'

const ORIGINAL_COPYRIGHT = 'Copyright (c) 2026 Lovecast Inc.'

export function AboutPane(): React.JSX.Element {
  const t = useTranslate()
  const [nameEntry, licenseEntry] = getAboutPaneSearchEntries()
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void window.api.app.getVersion().then((value) => {
      if (!cancelled) {
        setVersion(value)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <div className="conidia-landing flex items-center gap-5 overflow-hidden rounded-2xl border border-border px-6 py-5">
        <div className="conidia-landing-spore relative flex size-16 shrink-0 items-center justify-center">
          <img src={logo} alt="" className="relative size-12" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-2xl font-light lowercase tracking-[0.18em] text-foreground">
            {t('settings.about.wordmark', 'conidia')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('settings.about.tagline', 'A workspace where coding agents grow side by side.')}
          </p>
          <span className="inline-flex rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] tabular-nums text-primary">
            {version ? `v${version}` : '…'}
          </span>
        </div>
      </div>

      <SettingsGroup title={t('settings.about.group.conidia', 'Conidia')}>
        <SearchableSetting
          title={nameEntry.title}
          description={nameEntry.description}
          keywords={nameEntry.keywords}
        >
          <SettingsRow label={nameEntry.title} description={nameEntry.description} control={null} />
        </SearchableSetting>
        <SettingsRow
          label={t('settings.about.version.title', 'Version')}
          description={t('settings.about.version.description', 'The installed Conidia release.')}
          control={
            <span className="text-sm tabular-nums text-muted-foreground">
              {version ?? t('settings.about.version.loading', 'Loading…')}
            </span>
          }
        />
      </SettingsGroup>

      <SettingsGroup title={t('settings.about.group.legal', 'Legal')}>
        <SearchableSetting
          title={licenseEntry.title}
          description={licenseEntry.description}
          keywords={licenseEntry.keywords}
        >
          <SettingsRow
            label={licenseEntry.title}
            description={t(
              'settings.about.license.notice',
              'MIT License. {{copyright}} The original license text ships with the application in LICENSE.',
              { copyright: ORIGINAL_COPYRIGHT }
            )}
            control={null}
          />
        </SearchableSetting>
      </SettingsGroup>
    </div>
  )
}
