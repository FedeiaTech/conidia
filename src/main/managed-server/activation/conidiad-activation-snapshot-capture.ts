/** Capture runs only after the incumbent's confirmed exit: a live SQLite WAL is not a backup boundary. */
import { execConidiadStateMutationOr } from '../host-state/conidiad-state-mutation-exec'
import { conidiadSnapshotsRoot } from '../host-state/conidiad-snapshot-room'
import {
  captureConidiadStateSnapshotCommand,
  parseConidiadSnapshotCapture
} from '../host-state/conidiad-state-snapshot'
import { conidiadSnapshotFailureReason } from '../host-state/conidiad-state-snapshot-space'
import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'
import type { ConidiadActivationRecord, ConidiadStateSnapshot } from './conidiad-activation-record'
import type { ConidiadActivateTransaction } from './conidiad-activation-transaction'
import { conidiadSnapshotPath } from './conidiad-incumbent-recovery'
import type { ConidiadSlotOptions } from './conidiad-recovery-slot'

export type ConidiadActivationSnapshotCapture =
  | { state: 'captured' | 'empty'; snapshot: ConidiadStateSnapshot | null }
  | { state: 'failed'; reason: string | null }

export async function captureConidiadActivationSnapshot(
  options: ConidiadSlotOptions,
  transaction: Pick<ConidiadActivateTransaction, 'snapshot' | 'candidateVersion' | 'startedAt'>,
  recordBefore: ConidiadActivationRecord
): Promise<ConidiadActivationSnapshotCapture> {
  const { dirName } = transaction.snapshot
  const output = await execConidiadStateMutationOr(
    options,
    captureConidiadStateSnapshotCommand(
      options.host,
      options.userDataDir,
      conidiadSnapshotPath(options, dirName),
      conidiadRemoteBaseDir(options.host, options.remoteHome),
      {
        snapshotsRoot: conidiadSnapshotsRoot(options),
        keep: [dirName, ...(recordBefore.snapshot ? [recordBefore.snapshot.dirName] : [])]
      }
    ),
    'FAILED'
  )
  const state = parseConidiadSnapshotCapture(output)
  if (state === 'failed') {
    return { state, reason: conidiadSnapshotFailureReason(output) }
  }
  return {
    state,
    snapshot:
      state === 'captured'
        ? {
            dirName,
            takenBeforeVersion: transaction.candidateVersion,
            readableByVersion: recordBefore.active,
            takenAt: transaction.startedAt
          }
        : null
  }
}
