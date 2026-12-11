import type React from 'react'

import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  BANNER_ANIMATIONS,
  BANNER_STYLES,
  BANNER_SUBTITLE_MAX_LENGTH,
  BANNER_TEXT_MAX_LENGTH,
  type BannerAnimation,
  type BannerStyle
} from '../../../../../shared/banner/banner-settings'
import { SidebarBanner } from '../../sidebar/banner/SidebarBanner'
import { DebouncedSettingsTextInput } from '../form-controls/DebouncedSettingsTextInput'
import {
  SettingsRow,
  SettingsSegmentedControl,
  SettingsSwitchRow
} from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { getBannerPaneSearchEntries } from './banner-search'
import { useTranslate } from '@/i18n/use-translate'

type BannerPaneProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function BannerPane({ settings, updateSettings }: BannerPaneProps): React.JSX.Element {
  const t = useTranslate()
  const [enabledEntry, textEntry, subtitleEntry, styleEntry, animationEntry, pathEntry] =
    getBannerPaneSearchEntries()

  const styleLabels: Record<BannerStyle, string> = {
    bio: t('settings.banner.style.bio', 'Bioluminescent'),
    neon: t('settings.banner.style.neon', 'Neon'),
    retro: t('settings.banner.style.retro', 'Retro'),
    clean: t('settings.banner.style.clean', 'Clean')
  }
  const animationLabels: Record<BannerAnimation, string> = {
    none: t('settings.banner.animation.none', 'None'),
    glow: t('settings.banner.animation.glow', 'Glow'),
    flow: t('settings.banner.animation.flow', 'Flow')
  }

  return (
    <div className="space-y-6">
      <SettingsGroup title={t('settings.banner.group.banner', 'Banner')}>
        <SearchableSetting
          title={enabledEntry.title}
          description={enabledEntry.description}
          keywords={enabledEntry.keywords}
        >
          <SettingsSwitchRow
            label={enabledEntry.title}
            description={enabledEntry.description}
            checked={settings.bannerEnabled}
            onChange={() => updateSettings({ bannerEnabled: !settings.bannerEnabled })}
          />
        </SearchableSetting>

        <SearchableSetting
          title={textEntry.title}
          description={textEntry.description}
          keywords={textEntry.keywords}
        >
          <SettingsRow
            label={textEntry.title}
            description={textEntry.description}
            htmlFor="banner-text"
            control={
              <DebouncedSettingsTextInput
                id="banner-text"
                className="w-64"
                maxLength={BANNER_TEXT_MAX_LENGTH}
                value={settings.bannerText}
                commit={(next) => updateSettings({ bannerText: next })}
              />
            }
          />
        </SearchableSetting>

        <SearchableSetting
          title={subtitleEntry.title}
          description={subtitleEntry.description}
          keywords={subtitleEntry.keywords}
        >
          <SettingsRow
            label={subtitleEntry.title}
            description={subtitleEntry.description}
            htmlFor="banner-subtitle"
            control={
              <DebouncedSettingsTextInput
                id="banner-subtitle"
                className="w-64"
                maxLength={BANNER_SUBTITLE_MAX_LENGTH}
                value={settings.bannerSubtitle}
                commit={(next) => updateSettings({ bannerSubtitle: next })}
              />
            }
          />
        </SearchableSetting>

        <SearchableSetting
          title={styleEntry.title}
          description={styleEntry.description}
          keywords={styleEntry.keywords}
        >
          <SettingsRow
            label={styleEntry.title}
            description={styleEntry.description}
            control={
              <SettingsSegmentedControl
                ariaLabel={styleEntry.title}
                value={settings.bannerStyle}
                onChange={(bannerStyle) => updateSettings({ bannerStyle })}
                options={BANNER_STYLES.map((value) => ({ value, label: styleLabels[value] }))}
              />
            }
          />
        </SearchableSetting>

        <SearchableSetting
          title={animationEntry.title}
          description={animationEntry.description}
          keywords={animationEntry.keywords}
        >
          <SettingsRow
            label={animationEntry.title}
            description={animationEntry.description}
            control={
              <SettingsSegmentedControl
                ariaLabel={animationEntry.title}
                value={settings.bannerAnimation}
                onChange={(bannerAnimation) => updateSettings({ bannerAnimation })}
                options={BANNER_ANIMATIONS.map((value) => ({
                  value,
                  label: animationLabels[value]
                }))}
              />
            }
          />
        </SearchableSetting>

        <div className="pb-3">
          <SidebarBanner />
        </div>
      </SettingsGroup>

      <SettingsGroup title={t('settings.banner.group.cards', 'Workspace cards')}>
        <SearchableSetting
          title={pathEntry.title}
          description={pathEntry.description}
          keywords={pathEntry.keywords}
        >
          <SettingsSwitchRow
            label={pathEntry.title}
            description={pathEntry.description}
            checked={settings.showWorkspacePathOnCards}
            onChange={() =>
              updateSettings({ showWorkspacePathOnCards: !settings.showWorkspacePathOnCards })
            }
          />
        </SearchableSetting>
      </SettingsGroup>
    </div>
  )
}
