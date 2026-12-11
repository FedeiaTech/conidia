import {
  BUILT_IN_PLUGIN_CATALOGS_AVAILABLE,
  isOfficialMarketplaceGitSource,
  isSameGitRepository,
  OFFICIAL_MARKETPLACE_GIT_SOURCE,
  type PluginMarketplaceGitSource
} from '../../../shared/plugins/catalog/plugin-marketplace'
import { COMMUNITY_MARKETPLACE_GIT_SOURCE } from '../../../shared/plugins/catalog/plugin-install-link'
import type {
  PluginMarketplaceRegisteredSource,
  PluginMarketplaceStore
} from './plugin-marketplace-store'

type CatalogSource = Pick<PluginMarketplaceGitSource, 'url' | 'ref'>

function isBuiltInCatalog(source: CatalogSource): boolean {
  return (
    (source.ref === OFFICIAL_MARKETPLACE_GIT_SOURCE.ref &&
      isOfficialMarketplaceGitSource(source.url)) ||
    (source.ref === COMMUNITY_MARKETPLACE_GIT_SOURCE.ref &&
      isSameGitRepository(source.url, COMMUNITY_MARKETPLACE_GIT_SOURCE.url))
  )
}

/** Built-in catalogs are switched off as a pair while Conidia hosts none of its own. */
export function isPluginCatalogAvailable(source: CatalogSource): boolean {
  return BUILT_IN_PLUGIN_CATALOGS_AVAILABLE || !isBuiltInCatalog(source)
}

export async function listAvailablePluginCatalogs(
  store: PluginMarketplaceStore
): Promise<PluginMarketplaceRegisteredSource[]> {
  return (await store.listSources()).filter(({ source }) => isPluginCatalogAvailable(source))
}
