import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type { ConidiaProfileListResult } from '../../../shared/conidia-profiles/conidia-profiles'
import { getConidiaProfileListState } from '../../conidia-profiles/profile-index-store'
import { isMultiProfileUiEnabled } from '../../conidia-profiles/profile-ui-scope'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import type { RegisterConidiaProfileHandlersOptions } from './conidia-profile-action-handlers'

const CONIDIA_PROFILE_ACTION_IPC_CHANNELS = [
  'conidiaProfiles:createLocal',
  'conidiaProfiles:switch',
  'conidiaProfiles:transferProject',
  'conidiaProfiles:findProjectProfiles'
] as const

export function registerConidiaProfileHandlers(
  store: Store,
  options: RegisterConidiaProfileHandlersOptions = {}
): void {
  ipcMain.handle('conidiaProfiles:list', (): ConidiaProfileListResult => ({
    ...getConidiaProfileListState(),
    multiProfileUi: isMultiProfileUiEnabled()
  }))

  registerLazyIpcHandleGroup(CONIDIA_PROFILE_ACTION_IPC_CHANNELS, async (ipc) => {
    const { registerConidiaProfileActionHandlers } =
      await import('./conidia-profile-action-handlers')
    registerConidiaProfileActionHandlers(store, options, ipc)
  })
}
