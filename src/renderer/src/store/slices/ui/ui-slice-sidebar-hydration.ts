import type { PersistedUIState } from '../../../../../shared/conidia-profiles/persisted-ui-state-types'
import { hydrateAgentReadState } from './ui-slice-hydration-values'
import { withActivityMarkSeeds } from '../../../../../shared/agent-status/activity-marks/activity-mark-seeds'

/** Agents' read state with the sidebar's order, so hydration stays one spread. */
export function hydrateReadAndSidebarState(ui: PersistedUIState, localSeeds: readonly string[]) {
  return {
    ...hydrateAgentReadState(ui),
    sidebarProjectsFirst: ui.sidebarProjectsFirst === true,
    // Seeds only grow: a broadcast from before this window's last seed write must not take it back.
    activityMarkSeeds: withActivityMarkSeeds(localSeeds, ui.activityMarkSeeds)
  }
}
