import type { PreloadApi } from '../../../../../preload/api-types'
import {
  DEFAULT_LOCAL_CONIDIA_PROFILE_ID,
  createDefaultLocalConidiaProfile
} from '../../../../../shared/conidia-profiles/conidia-profiles'

export function createWebConidiaProfilesApi(): Partial<PreloadApi> {
  return {
    conidiaProfiles: {
      list: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_CONIDIA_PROFILE_ID,
          profiles: [createDefaultLocalConidiaProfile(0)],
          multiProfileUi: false
        }),
      createLocal: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_CONIDIA_PROFILE_ID,
          profiles: [createDefaultLocalConidiaProfile(0)],
          profile: createDefaultLocalConidiaProfile(0)
        }),
      switchProfile: () => Promise.resolve({ status: 'already-active' }),
      transferProject: (args) =>
        Promise.resolve({
          status: 'duplicate-target',
          sourceProfileId: args.sourceProfileId,
          targetProfileId: args.targetProfileId,
          sourceRepoId: args.repoId,
          duplicateRepoId: args.repoId
        }),
      findProjectProfiles: async () => ({ projects: [] })
    }
  }
}
