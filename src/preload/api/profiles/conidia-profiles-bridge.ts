import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'
import type {
  ConidiaProfileListResult,
  SwitchConidiaProfileResult,
  TransferConidiaProfileProjectResult
} from '../../../shared/conidia-profiles/conidia-profiles'
import { prepareAndInvokeAppRestart } from '../../renderer/restart/renderer-restart-wiring'
import { awaitBeforeUnloadCheckpoint } from '../../renderer/renderer-runtime'

export const conidiaProfilesApi = {
  list: () => ipcRenderer.invoke('conidiaProfiles:list'),
  createLocal: (args) => ipcRenderer.invoke('conidiaProfiles:createLocal', args),
  switchProfile: (args) =>
    prepareAndInvokeAppRestart(
      window,
      (): Promise<SwitchConidiaProfileResult> => ipcRenderer.invoke('conidiaProfiles:switch', args),
      awaitBeforeUnloadCheckpoint,
      (result) => result.status === 'relaunching'
    ),
  transferProject: async (args) => {
    const invoke = (): Promise<TransferConidiaProfileProjectResult> =>
      ipcRenderer.invoke('conidiaProfiles:transferProject', args)
    if (args.mode !== 'move') {
      return invoke()
    }
    const current: ConidiaProfileListResult = await ipcRenderer.invoke('conidiaProfiles:list')
    if (args.sourceProfileId !== current.activeProfileId) {
      return invoke()
    }
    return prepareAndInvokeAppRestart(
      window,
      invoke,
      awaitBeforeUnloadCheckpoint,
      (result) => result.status === 'transferred' && result.willRelaunch === true
    )
  },
  findProjectProfiles: (args) => ipcRenderer.invoke('conidiaProfiles:findProjectProfiles', args)
} satisfies PreloadApi['conidiaProfiles']
