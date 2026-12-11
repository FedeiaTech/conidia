import type { UISlice, UISliceGet, UISliceSet } from './ui-slice-contract'
import { withActivityMarkSeeds } from '../../../../../shared/agent-status/activity-marks/activity-mark-seeds'

/** The sidebar's persisted preferences and the activity marks seeded for rows already read. */
export function createUiSidebarPreferenceActions(
  set: UISliceSet,
  get: UISliceGet
): Partial<UISlice> {
  return {
    activityMarkSeeds: [],
    addActivityMarkSeed: (key) => {
      const current = get().activityMarkSeeds
      if (current.includes(key)) {
        return
      }
      const activityMarkSeeds = withActivityMarkSeeds(current, [key])
      set({ activityMarkSeeds })
      // Called from sync code paths: a throwing bridge must not break them.
      new Promise<unknown>((resolve) =>
        resolve(window.api.ui.set({ activityMarkSeeds: [...activityMarkSeeds] }))
      ).catch(console.error)
    },
    sidebarProjectsFirst: false,
    setSidebarProjectsFirst: (sidebarProjectsFirst) => {
      set({ sidebarProjectsFirst })
      window.api.ui.set({ sidebarProjectsFirst }).catch(console.error)
    }
  }
}
