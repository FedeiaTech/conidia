import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  ConidiadManagedConversionResult,
  ConidiadManagedPendingMigrationRow
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { listPendingManagedConidiadMigrations } from '../../../managed-server/lifecycle/conidiad-managed-migration-status'
import { convertSshTargetToManagedConidiad } from '../../../managed-server/lifecycle/conidiad-runtime-conversion'
import { conversionCollaborators } from '../../../managed-server/lifecycle/conidiad-runtime-conversion-wiring'
import { requiredString } from './conidiad-runtime-lifecycle-handlers'

export function registerConidiadRuntimeConversionHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:convertSshHostToManagedConidiad',
    (
      _event,
      args: { sshTargetId: string; name: string }
    ): Promise<ConidiadManagedConversionResult> => {
      return convertSshTargetToManagedConidiad(getUserDataPath(), {
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        name: requiredString(args?.name, 'Server name'),
        ...conversionCollaborators()
      })
    }
  )
  ipc.handle(
    'runtimeEnvironments:listPendingConidiadMigrations',
    (): ConidiadManagedPendingMigrationRow[] => listPendingManagedConidiadMigrations(getUserDataPath())
  )
}
