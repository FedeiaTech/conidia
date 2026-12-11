import type { SettingsSearchEntry } from '../search/settings-search'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export const getAboutPaneSearchEntries = createLocalizedCatalog((): SettingsSearchEntry[] => [
  {
    title: translate('settings.about.name.title', 'About Conidia'),
    description: translate(
      'settings.about.name.description',
      'Conidia are spores released to colonize new spaces quickly, like the agents that run here.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.about.keywords.about', 'about'),
      ...translateSearchKeyword('settings.about.keywords.version', 'version'),
      ...translateSearchKeyword('settings.about.keywords.conidia', 'conidia')
    ]
  },
  {
    title: translate('settings.about.license.title', 'License and attribution'),
    description: translate(
      'settings.about.license.description',
      'Conidia is built on open-source software released under the MIT license.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.about.keywords.license', 'license'),
      ...translateSearchKeyword('settings.about.keywords.attribution', 'attribution'),
      ...translateSearchKeyword('settings.about.keywords.open-source', 'open source')
    ]
  }
])
