/** Unchanged state makes restoring the snapshot a no-op, so rollback is one atomic record write. Any doubt keeps record and snapshot. */
import { execConidiadRemote } from '../install/conidiad-remote-runtime-control'
import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'
import {
  compareConidiadStateSnapshotCommand,
  conidiadSnapshotIsUnchanged
} from '../host-state/conidiad-state-snapshot'
import { CONIDIAD_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { errorMessage } from '../../../shared/errors/error-message'
import { withConidiadActivationLock } from './conidiad-activation-lock'
import { withRolledBackVersion, type ConidiadActivationRecord } from './conidiad-activation-record'
import {
  readConidiadActivationRecordStrict,
  writeConidiadActivationRecord
} from './conidiad-activation-record-store'
import { readConidiadActivationTransaction } from './conidiad-activation-transaction-store'
import {
  initialConidiadActivationAdmissionCommand,
  parseInitialConidiadActivationAdmission
} from './conidiad-initial-activation-admission'
import { conidiadSnapshotPath } from './conidiad-incumbent-recovery'
import type { ConidiadSlotOptions } from './conidiad-recovery-slot'

export type ConidiadUnchangedStateRollback =
  | { outcome: 'rolled-back'; record: ConidiadActivationRecord }
  /** `retry` marks a refusal another run or a later boot may clear by itself. */
  | { outcome: 'refused'; code: string; retry: boolean; reason: string }

export async function rollBackUnchangedConidiadActivation(
  options: ConidiadSlotOptions,
  input: {
    /** The unusable active slot; a record that moved on is not this caller's to roll back. */
    activeVersion: string
    /** Proves the exact predecessor and names a slot dir whose runtime can run the owner probe. */
    provePredecessor: (
      record: ConidiadActivationRecord
    ) => Promise<{ runtimeDir: string } | { refusal: string }>
    now?: () => Date
  }
): Promise<ConidiadUnchangedStateRollback> {
  const refuse = (code: string, reason: string, retry = false): ConidiadUnchangedStateRollback => ({
    outcome: 'refused',
    code,
    retry,
    reason
  })
  try {
    return await withConidiadActivationLock<ConidiadUnchangedStateRollback>(
      options,
      async () => {
        if (await readConidiadActivationTransaction(options)) {
          return refuse(
            'conidiad_boot_rollback_transaction_pending',
            'An interrupted activation must be reconciled first.',
            true
          )
        }
        const record = await readConidiadActivationRecordStrict(options)
        if (record.active !== input.activeVersion) {
          return refuse(
            'conidiad_boot_rollback_record_changed',
            'Another run changed the activation record.',
            true
          )
        }
        if (!record.snapshot) {
          return refuse(
            'conidiad_boot_rollback_snapshot_missing',
            'The activation record names no pre-activation snapshot.'
          )
        }
        const predecessor = await input.provePredecessor(record)
        if ('refusal' in predecessor) {
          return refuse('conidiad_boot_rollback_no_safe_predecessor', predecessor.refusal)
        }
        const owner = parseInitialConidiadActivationAdmission(
          await execConidiadRemote(
            options,
            initialConidiadActivationAdmissionCommand(
              options.host,
              options.userDataDir,
              predecessor.runtimeDir,
              options.nodePath
            )
          )
        )
        if (owner.decision !== 'proceed') {
          return refuse(owner.code, owner.reason, true)
        }
        const snapshotDir = conidiadSnapshotPath(options, record.snapshot.dirName)
        const comparison = await execConidiadRemote(
          options,
          compareConidiadStateSnapshotCommand(
            options.host,
            options.userDataDir,
            snapshotDir,
            conidiadRemoteBaseDir(options.host, options.remoteHome)
          )
        ).catch(() => '')
        if (!conidiadSnapshotIsUnchanged(comparison)) {
          return refuse(
            CONIDIAD_RECOVERY_CHANGED_STATE_CODE,
            `Profile state changed since the snapshot at ${snapshotDir} (or the comparison ` +
              'could not be made), so the previous build was not started against it. The ' +
              'snapshot is retained.'
          )
        }
        const rolledBack = withRolledBackVersion(record, (input.now ?? (() => new Date()))())
        await writeConidiadActivationRecord(options, rolledBack)
        return { outcome: 'rolled-back', record: rolledBack }
      },
      () =>
        refuse('conidiad_boot_rollback_fence_held', 'Another run holds the activation fence.', true)
    )
  } catch (error) {
    return refuse(
      'conidiad_boot_rollback_unverifiable',
      `The rollback preconditions could not be verified: ${errorMessage(error)}`
    )
  }
}
