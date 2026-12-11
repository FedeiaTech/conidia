import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type {
  ConidiaProfileSummary,
  SwitchConidiaProfileResult,
  TransferConidiaProfileProjectArgs,
  TransferConidiaProfileProjectResult
} from '../../../../../shared/conidia-profiles/conidia-profiles'
import type { AppState } from '../../types'

export type ConidiaProfilesSlice = {
  conidiaProfiles: ConidiaProfileSummary[]
  activeConidiaProfileId: string | null
  conidiaProfilesMultiProfileUi: boolean
  conidiaProfilesLoading: boolean
  conidiaProfileSwitching: boolean
  fetchConidiaProfiles: () => Promise<void>
  createLocalConidiaProfile: (name?: string) => Promise<ConidiaProfileSummary | null>
  switchConidiaProfile: (profileId: string) => Promise<SwitchConidiaProfileResult | null>
  transferConidiaProfileProject: (
    args: TransferConidiaProfileProjectArgs
  ) => Promise<TransferConidiaProfileProjectResult | null>
}

export const createConidiaProfilesSlice: StateCreator<AppState, [], [], ConidiaProfilesSlice> = (
  set,
  get
) => ({
  conidiaProfiles: [],
  activeConidiaProfileId: null,
  conidiaProfilesMultiProfileUi: false,
  conidiaProfilesLoading: false,
  conidiaProfileSwitching: false,

  fetchConidiaProfiles: async () => {
    set({ conidiaProfilesLoading: true })
    try {
      const state = await window.api.conidiaProfiles.list()
      set({
        activeConidiaProfileId: state.activeProfileId,
        conidiaProfiles: state.profiles,
        conidiaProfilesMultiProfileUi: state.multiProfileUi,
        conidiaProfilesLoading: false
      })
    } catch (err) {
      console.error('Failed to fetch Conidia profiles:', err)
      set({ conidiaProfilesLoading: false })
    }
  },

  createLocalConidiaProfile: async (name) => {
    try {
      const state = await window.api.conidiaProfiles.createLocal({ name })
      set({
        activeConidiaProfileId: state.activeProfileId,
        conidiaProfiles: state.profiles
      })
      return state.profile
    } catch (err) {
      console.error('Failed to create Conidia profile:', err)
      toast.error(
        translate('auto.store.slices.conidia.profiles.612f7f6861', 'Failed to create profile'),
        {
          description: err instanceof Error ? err.message : String(err)
        }
      )
      return null
    }
  },

  switchConidiaProfile: async (profileId) => {
    if (!profileId || profileId === get().activeConidiaProfileId) {
      return { status: 'already-active' }
    }
    set({ conidiaProfileSwitching: true })
    try {
      const result = await window.api.conidiaProfiles.switchProfile({ profileId })
      if (result?.status !== 'relaunching') {
        // Only actual relaunch locks switcher; stale already-active answers must unlock it.
        set({ conidiaProfileSwitching: false })
      }
      return result
    } catch (err) {
      console.error('Failed to switch Conidia profile:', err)
      set({ conidiaProfileSwitching: false })
      toast.error(
        translate('auto.store.slices.conidia.profiles.7d4bc516ee', 'Failed to switch profile'),
        {
          description: err instanceof Error ? err.message : String(err)
        }
      )
      return null
    }
  },

  transferConidiaProfileProject: async (args) => {
    try {
      const result = await window.api.conidiaProfiles.transferProject(args)
      if (result.status === 'duplicate-target') {
        toast.error(
          translate(
            'auto.store.slices.conidia.profiles.f518e89aa5',
            'Project already exists in that profile'
          )
        )
      }
      if (result.status === 'transferred' && result.willRelaunch) {
        set({ conidiaProfileSwitching: true })
      }
      return result
    } catch (err) {
      console.error('Failed to transfer Conidia profile project:', err)
      toast.error(
        translate('auto.store.slices.conidia.profiles.f03ae7f27b', 'Failed to transfer project'),
        {
          description: err instanceof Error ? err.message : String(err)
        }
      )
      return null
    }
  }
})
