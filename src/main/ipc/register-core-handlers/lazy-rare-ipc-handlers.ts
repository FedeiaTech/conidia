import type { Store } from '../../persistence/loading-store/store'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import { ARTIFACTS_IPC_CHANNELS } from '../../../shared/artifacts/artifact-ipc'
import { UPDATES_IPC_CHANNELS } from '../../../shared/updates/update-install'

export const NOTEBOOK_IPC_CHANNELS = [
  'notebook:listPythonEnvironments',
  'notebook:describePython',
  'notebook:startKernel',
  'notebook:installIpykernel',
  'notebook:createVenv',
  'notebook:execute',
  'notebook:interrupt',
  'notebook:shutdownKernel'
] as const

export const CONIDIA_UNINSTALL_IPC_CHANNELS = [
  'conidiaUninstall:getPlan',
  'conidiaUninstall:runStep',
  'conidiaUninstall:finish'
] as const

export const BITBUCKET_IPC_CHANNELS = [
  'bitbucket:connect',
  'bitbucket:disconnect',
  'bitbucket:status'
] as const

export const EXPORT_IPC_CHANNELS = ['export:html-to-pdf'] as const
export const LINK_PREVIEW_IPC_CHANNELS = ['linkPreview:get'] as const

export function registerLazyRareIpcHandlers(store: Store): void {
  registerLazyIpcHandleGroup(CONIDIA_UNINSTALL_IPC_CHANNELS, async (ipc) => {
    const { registerConidiaUninstallHandlers } = await import('../conidia-uninstall')
    registerConidiaUninstallHandlers(store, ipc)
  })
  registerLazyIpcHandleGroup(BITBUCKET_IPC_CHANNELS, async (ipc) => {
    const { registerBitbucketHandlers } = await import('../source-control/bitbucket')
    registerBitbucketHandlers(ipc)
  })
  registerLazyIpcHandleGroup(EXPORT_IPC_CHANNELS, async (ipc) => {
    const { registerExportHandlers } = await import('../export')
    registerExportHandlers(ipc)
  })
  registerLazyIpcHandleGroup(NOTEBOOK_IPC_CHANNELS, async (ipc) => {
    const { registerNotebookHandlers } = await import('../notebook')
    registerNotebookHandlers(store, ipc)
  })
  registerLazyIpcHandleGroup(ARTIFACTS_IPC_CHANNELS, async (ipc) => {
    const { registerArtifactsHandlers } = await import('../artifacts')
    registerArtifactsHandlers(ipc)
  })
  registerLazyIpcHandleGroup(UPDATES_IPC_CHANNELS, async (ipc) => {
    const { registerUpdatesHandlers } = await import('../updates')
    registerUpdatesHandlers(ipc)
  })
  registerLazyIpcHandleGroup(LINK_PREVIEW_IPC_CHANNELS, async (ipc) => {
    const { registerLinkPreviewHandlers } = await import('../link-preview')
    registerLinkPreviewHandlers(ipc)
  })
}
