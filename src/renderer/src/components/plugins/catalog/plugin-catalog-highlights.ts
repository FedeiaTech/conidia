import { needsNewerConidia, type PluginListEntry } from '../list/plugin-list-entries'
import { pickNewPlugins } from '../../../../../shared/plugins/catalog/plugin-added-at'
import { pluginListedAt } from '../list/plugin-listed-at'

/**
 * Cards the Newly added row renders: two full rows of the widest (four-column) grid. The grid shows
 * two full rows of its current column count, so a ninth card would never show.
 */
export const PLUGIN_NEWLY_ADDED_LIMIT = 8

/** A plugin someone could install from a highlight row right now. */
function isOfferable(entry: PluginListEntry, conidiaVersion: string | null): boolean {
  const listing = entry.listing
  return Boolean(
    listing && !entry.installed && !needsNewerConidia(entry.minimumConidia, conidiaVersion)
  )
}

/**
 * Newest listings first, inside the website's 30-day window, up to two four-column rows. Empty hides
 * the row: no plugin has an estimated listing date, or none is recent and installable.
 */
export function pickNewlyAddedPlugins(
  entries: readonly PluginListEntry[],
  conidiaVersion: string | null,
  now: number
): PluginListEntry[] {
  return pickNewPlugins(
    entries.filter((entry) => isOfferable(entry, conidiaVersion)),
    pluginListedAt,
    now,
    { limit: PLUGIN_NEWLY_ADDED_LIMIT }
  )
}
