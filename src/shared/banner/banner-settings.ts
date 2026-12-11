export const BANNER_STYLES = ['bio', 'neon', 'retro', 'clean'] as const
export type BannerStyle = (typeof BANNER_STYLES)[number]

export const BANNER_ANIMATIONS = ['none', 'glow', 'flow'] as const
export type BannerAnimation = (typeof BANNER_ANIMATIONS)[number]

export const BANNER_TEXT_MAX_LENGTH = 16
export const BANNER_SUBTITLE_MAX_LENGTH = 48

export type BannerSettings = {
  bannerEnabled: boolean
  bannerText: string
  bannerSubtitle: string
  bannerStyle: BannerStyle
  bannerAnimation: BannerAnimation
  showWorkspacePathOnCards: boolean
}

export const DEFAULT_BANNER_SETTINGS: BannerSettings = {
  bannerEnabled: true,
  bannerText: 'CONIDIA',
  bannerSubtitle: 'by iaTech',
  bannerStyle: 'bio',
  bannerAnimation: 'glow',
  showWorkspacePathOnCards: true
}

function pickOption<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback
}

function clampText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : ''
}

// Why: every writer (Settings UI, CLI, plugins) goes through here so persisted values stay renderable.
export function normalizeBannerSettingsUpdates(
  updates: Partial<BannerSettings>
): Partial<BannerSettings> {
  const normalized: Partial<BannerSettings> = {}
  if ('bannerEnabled' in updates) {
    normalized.bannerEnabled = updates.bannerEnabled === true
  }
  if ('bannerText' in updates) {
    normalized.bannerText = clampText(updates.bannerText, BANNER_TEXT_MAX_LENGTH)
  }
  if ('bannerSubtitle' in updates) {
    normalized.bannerSubtitle = clampText(updates.bannerSubtitle, BANNER_SUBTITLE_MAX_LENGTH)
  }
  if ('bannerStyle' in updates) {
    normalized.bannerStyle = pickOption(
      updates.bannerStyle,
      BANNER_STYLES,
      DEFAULT_BANNER_SETTINGS.bannerStyle
    )
  }
  if ('bannerAnimation' in updates) {
    normalized.bannerAnimation = pickOption(
      updates.bannerAnimation,
      BANNER_ANIMATIONS,
      DEFAULT_BANNER_SETTINGS.bannerAnimation
    )
  }
  if ('showWorkspacePathOnCards' in updates) {
    normalized.showWorkspacePathOnCards = updates.showWorkspacePathOnCards === true
  }
  return normalized
}

/** Profiles still showing the previous default banner take the new one; any custom text is kept. */
export function migrateLegacyBannerText(
  settings: Partial<BannerSettings> | undefined
): Partial<BannerSettings> {
  const wasOldNeonDefault = settings?.bannerText === 'CONIDIA' && settings?.bannerStyle === 'neon'
  if (wasOldNeonDefault) {
    return { bannerStyle: 'bio' }
  }
  return settings?.bannerText === 'IATECH' && settings?.bannerSubtitle === 'Fede Iacono'
    ? {
        bannerText: DEFAULT_BANNER_SETTINGS.bannerText,
        bannerSubtitle: DEFAULT_BANNER_SETTINGS.bannerSubtitle
      }
    : {}
}
