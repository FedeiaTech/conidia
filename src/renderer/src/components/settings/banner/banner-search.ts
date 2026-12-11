import type { SettingsSearchEntry } from '../search/settings-search'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export const getBannerPaneSearchEntries = createLocalizedCatalog((): SettingsSearchEntry[] => [
  {
    title: translate('settings.banner.enabled.title', 'Show banner'),
    description: translate(
      'settings.banner.enabled.description',
      'Show the custom banner at the top of the left sidebar.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.banner.keywords.banner', 'banner'),
      ...translateSearchKeyword('settings.banner.keywords.logo', 'logo'),
      ...translateSearchKeyword('settings.banner.keywords.sidebar', 'sidebar')
    ]
  },
  {
    title: translate('settings.banner.text.title', 'Banner text'),
    description: translate(
      'settings.banner.text.description',
      'Main banner message. Letters, numbers and a few symbols render as large block art; anything else shows as plain text.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.banner.keywords.banner', 'banner'),
      ...translateSearchKeyword('settings.banner.keywords.title', 'title'),
      ...translateSearchKeyword('settings.banner.keywords.message', 'message')
    ]
  },
  {
    title: translate('settings.banner.subtitle.title', 'Banner subtitle'),
    description: translate(
      'settings.banner.subtitle.description',
      'Smaller line shown under the banner text. Leave empty to hide it.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.banner.keywords.subtitle', 'subtitle'),
      ...translateSearchKeyword('settings.banner.keywords.name', 'name')
    ]
  },
  {
    title: translate('settings.banner.style.title', 'Banner style'),
    description: translate(
      'settings.banner.style.description',
      'Neon glow, retro green terminal, or a clean look that follows your theme.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.banner.keywords.style', 'style'),
      ...translateSearchKeyword('settings.banner.keywords.neon', 'neon'),
      ...translateSearchKeyword('settings.banner.keywords.retro', 'retro')
    ]
  },
  {
    title: translate('settings.banner.animation.title', 'Banner animation'),
    description: translate(
      'settings.banner.animation.description',
      'Choose no animation, a pulsing glow, or a color flow. Turned off by Reduce visual effects.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.banner.keywords.animation', 'animation'),
      ...translateSearchKeyword('settings.banner.keywords.glow', 'glow')
    ]
  },
  {
    title: translate('settings.banner.workspacePath.title', 'Show workspace path'),
    description: translate(
      'settings.banner.workspacePath.description',
      'Show the full local folder path under each workspace in the left sidebar.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.banner.keywords.path', 'path'),
      ...translateSearchKeyword('settings.banner.keywords.folder', 'folder'),
      ...translateSearchKeyword('settings.banner.keywords.workspace', 'workspace')
    ]
  }
])
