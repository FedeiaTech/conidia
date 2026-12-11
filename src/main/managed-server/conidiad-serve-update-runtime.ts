// Plain-Node runtime entrypoint loaded by `conidia serve --supervise` update helpers after electron-vite replaces out/main.
export { evaluateConidiadActivation } from './activation/conidiad-activation-gate'
export {
  resolveConidiadActivationReadinessTimeout,
  withConidiadActivationLock
} from './activation/conidiad-activation-lock'
export { withActivatedVersion } from './activation/conidiad-activation-record'
export { captureConidiadActivationSnapshot } from './activation/conidiad-activation-snapshot-capture'
export {
  readConidiadCandidateProcess,
  conidiadCandidateWasLastOwner,
  stopRecordedConidiadCandidate
} from './activation/conidiad-foreground-candidate-process'
export { putTransactionIncumbentBack } from './activation/conidiad-transaction-incumbent'
export {
  readConidiadActivationRecord,
  readConidiadActivationRecordStrict,
  writeConidiadActivationRecord
} from './activation/conidiad-activation-record-store'
export { recoverInterruptedConidiadActivation } from './activation/conidiad-activation-recovery'
export { writeConidiadActivationTransaction } from './activation/conidiad-activation-transaction-store'
export {
  createConidiadActivationTransaction,
  withConidiadActivationCandidateProcess,
  withConidiadActivationCandidateReady,
  withConidiadActivationIncumbentStopped,
  withConidiadActivationSnapshot
} from './activation/conidiad-activation-transaction-transitions'
export {
  initConidiadHeldFenceTokenFile,
  CONIDIAD_HELD_FENCE_TOKENS_FILE_NAME
} from './activation/conidiad-held-fence-tokens'
export { conidiadSnapshotPath, recoverConidiadIncumbent } from './activation/conidiad-incumbent-recovery'
export { CONIDIAD_SHUTDOWN_DEADLINE_MS } from '../conidiad/host-lifecycle/managed-stop/conidiad-stop-deadlines'
export { resolveConidiadSlotIdentity } from './activation/conidiad-recovery-slot'
export { rollBackUnchangedConidiadActivation } from './activation/conidiad-unchanged-state-rollback'
export { conidiadSnapshotsRoot } from './host-state/conidiad-snapshot-room'
export { execConidiadStateMutationOr } from './host-state/conidiad-state-mutation-exec'
export {
  captureConidiadStateSnapshotCommand,
  conidiadSnapshotDirName,
  parseConidiadSnapshotCapture
} from './host-state/conidiad-state-snapshot'
export { conidiadSnapshotFailureReason } from './host-state/conidiad-state-snapshot-space'
export { createLocalConidiadHostTransport } from './install/conidiad-local-host-transport'
export { readRemoteConidiadBuildHash } from './install/conidiad-remote-build-hash'
export { gcOldConidiadVersions } from './install/conidiad-remote-gc'
export { conidiadRemoteBaseDir } from './install/conidiad-remote-windows-node'
export { acquireProfileStateMaintenance } from '../persistence/profile-state/access/profile-state-access'
export { CONIDIAD_INSTALL_MODEL, remoteInstallVersionDirRegex } from './install/remote-install-model'
export { gcRemoteNodeRuntimeStore } from './install/remote-node-runtime-store-gc'
export {
  computeRemoteInstallDir,
  isRemoteInstallComplete
} from './install/remote-versioned-install'
export { getRemoteHostPlatform } from '../ssh/remote-host/ssh-remote-platform'
