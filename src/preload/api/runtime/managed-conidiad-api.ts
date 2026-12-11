/** Managed conidiad servers over SSH; desktop-only, so web clients leave it undefined. */
import { ipcRenderer } from 'electron'
import type {
  ConidiadDeltaMovePreview,
  ConidiadDeltaMoveResult,
  ConidiadManagedCancelStopResult,
  ConidiadManagedConversionResult,
  ConidiadManagedDeployResult,
  ConidiadManagedForgetResult,
  ConidiadManagedPastLiveTerminals,
  ConidiadManagedPendingMigrationRow,
  ConidiadManagedRecoveryResult,
  ConidiadManagedRestartResult,
  ConidiadManagedStaleLockReclaimRequest,
  ConidiadManagedStaleLockReclaimResult,
  ConidiadManagedRollbackResult,
  ConidiadManagedRuntimeStatus,
  ConidiadManagedStopResult
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import type { PublicKnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  RuntimeSshAccessLinkRequest,
  RuntimeSshAccessUnlinkRequest
} from '../../../shared/remote-runtime/host-catalog/runtime-ssh-access'

export type ManagedConidiadPreloadApi = {
  deploy: (args: {
    name: string
    sshTargetId: string
    force?: boolean
  }) => Promise<ConidiadManagedDeployResult>
  getStatus: (args: { selector: string }) => Promise<ConidiadManagedRuntimeStatus>
  update: (args: {
    selector: string
    force?: boolean
    pastLiveTerminals?: ConidiadManagedPastLiveTerminals
  }) => Promise<ConidiadManagedDeployResult>
  rollback: (args: { selector: string }) => Promise<ConidiadManagedRollbackResult>
  recover: (args: {
    selector: string
    /** Restore the snapshot over state a rejected build changed; see CONIDIAD_RECOVERY_CHANGED_STATE_CODE. */
    acceptChangedState?: boolean
  }) => Promise<ConidiadManagedRecoveryResult>
  /** Restarts from this client's SSH session; refused while terminals run. */
  restart: (args: { selector: string }) => Promise<ConidiadManagedRestartResult>
  /** Without `yes`, only reports whether the host's instance lock may be cleared. */
  reclaimStaleLock: (
    args: { selector: string } & ConidiadManagedStaleLockReclaimRequest
  ) => Promise<ConidiadManagedStaleLockReclaimResult>
  stop: (args: { selector: string }) => Promise<ConidiadManagedStopResult>
  cancelStop: (args: { selector: string }) => Promise<ConidiadManagedCancelStopResult>
  forget: (args: { selector: string }) => Promise<ConidiadManagedForgetResult>
  linkSshAccess: (args: RuntimeSshAccessLinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  unlinkSshAccess: (args: RuntimeSshAccessUnlinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  convertSshHost: (args: {
    sshTargetId: string
    name: string
  }) => Promise<ConidiadManagedConversionResult>
  listPendingMigrations: () => Promise<ConidiadManagedPendingMigrationRow[]>
  previewDeltaMove: (args: { sshTargetId: string }) => Promise<ConidiadDeltaMovePreview>
  moveDelta: (args: { sshTargetId: string }) => Promise<ConidiadDeltaMoveResult>
  keepServerVersion: (args: { sshTargetId: string }) => Promise<void>
  /** "Move anyway": the next connect leaves what can't move on this desktop. */
  allowMoveLeavingBehind: (args: { sshTargetId: string }) => Promise<void>
}

export const managedConidiadApi: ManagedConidiadPreloadApi = {
  deploy: (args) => ipcRenderer.invoke('runtimeEnvironments:deployConidiad', args),
  getStatus: (args) => ipcRenderer.invoke('runtimeEnvironments:getConidiadStatus', args),
  update: (args) => ipcRenderer.invoke('runtimeEnvironments:updateConidiad', args),
  rollback: (args) => ipcRenderer.invoke('runtimeEnvironments:rollbackConidiad', args),
  recover: (args) => ipcRenderer.invoke('runtimeEnvironments:recoverConidiad', args),
  restart: (args) => ipcRenderer.invoke('runtimeEnvironments:restartConidiad', args),
  reclaimStaleLock: (args) => ipcRenderer.invoke('runtimeEnvironments:reclaimConidiadStaleLock', args),
  stop: (args) => ipcRenderer.invoke('runtimeEnvironments:stopConidiad', args),
  cancelStop: (args) => ipcRenderer.invoke('runtimeEnvironments:cancelConidiadStop', args),
  forget: (args) => ipcRenderer.invoke('runtimeEnvironments:forgetConidiad', args),
  linkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:linkSshAccess', args),
  unlinkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:unlinkSshAccess', args),
  convertSshHost: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:convertSshHostToManagedConidiad', args),
  listPendingMigrations: () => ipcRenderer.invoke('runtimeEnvironments:listPendingConidiadMigrations'),
  previewDeltaMove: (args) => ipcRenderer.invoke('runtimeEnvironments:previewConidiadDeltaMove', args),
  moveDelta: (args) => ipcRenderer.invoke('runtimeEnvironments:moveConidiadDelta', args),
  keepServerVersion: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:keepConidiadServerVersion', args),
  allowMoveLeavingBehind: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:allowConidiadMoveLeavingBehind', args)
}
