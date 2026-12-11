import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type { ConidiadManagedRuntimeStatus } from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { createManagedConidiadEnvironment } from '../../../managed-server/lifecycle/conidiad-runtime-deployment'
import { getManagedConidiadRuntimeStatus } from '../../../managed-server/lifecycle/conidiad-runtime-status'

export function registerConidiadRuntimeLifecycleHandlers(
  options: {
    getUserDataPath: () => string
  },
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:deployConidiad',
    async (_event, args: { name: string; sshTargetId: string; force?: boolean }) =>
      createManagedConidiadEnvironment(options.getUserDataPath(), {
        name: requiredString(args?.name, 'Server name'),
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        force: args?.force === true
      })
  )
  ipc.handle(
    'runtimeEnvironments:getConidiadStatus',
    (_event, args: { selector: string }): Promise<ConidiadManagedRuntimeStatus> =>
      getManagedConidiadRuntimeStatus(
        options.getUserDataPath(),
        requiredString(args?.selector, 'Server')
      )
  )
}

export function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required.`)
  }
  return value.trim()
}
