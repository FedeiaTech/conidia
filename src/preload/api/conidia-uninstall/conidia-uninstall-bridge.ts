import { ipcRenderer } from 'electron'
import type {
  ConidiaUninstallFinishAction,
  ConidiaUninstallPlan,
  ConidiaUninstallRunStepArgs
} from '../../../shared/uninstall/conidia-uninstall-types'
import type { PreloadApi } from '../../api-types'

export const conidiaUninstallApi = {
  getPlan: (): Promise<ConidiaUninstallPlan> => ipcRenderer.invoke('conidiaUninstall:getPlan'),
  runStep: (args: ConidiaUninstallRunStepArgs): Promise<ConidiaUninstallPlan> =>
    ipcRenderer.invoke('conidiaUninstall:runStep', args),
  finish: (action: ConidiaUninstallFinishAction): Promise<void> =>
    ipcRenderer.invoke('conidiaUninstall:finish', action)
} satisfies PreloadApi['conidiaUninstall']
