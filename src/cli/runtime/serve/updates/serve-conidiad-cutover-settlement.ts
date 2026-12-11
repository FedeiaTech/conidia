/** Ends a cutover on one proven slot. Collection is never run here: the generation that serves next owns it. */
import type { ConidiadPendingActivationIntent } from '../../../../shared/remote-runtime/serve-supervisor/conidiad-supervised-update-handoff'
import type { ConidiadActivationLockControl } from '../../../../main/managed-server/activation/conidiad-activation-lock'
import type {
  ConidiadActivationRecord,
  ConidiadBaseIdentity,
  ConidiadStateSnapshot
} from '../../../../main/managed-server/activation/conidiad-activation-record'
import type { ConidiadActivateTransaction } from '../../../../main/managed-server/activation/conidiad-activation-transaction'
import type {
  ConidiadSlotIdentity,
  ConidiadSlotOptions
} from '../../../../main/managed-server/activation/conidiad-recovery-slot'
import {
  putTransactionIncumbentBack,
  withActivatedVersion,
  withConidiadActivationCandidateReady,
  writeConidiadActivationRecord,
  writeConidiadActivationTransaction
} from '../../../../main/managed-server/conidiad-serve-update-runtime'
import { supervisedConidiadRecoveryOptions } from './serve-conidiad-recovery-options'
import {
  clearConidiadUpdateFailureNotice,
  writeConidiadUpdateFailureNotice
} from './serve-conidiad-pending-intent'

/** Retiring slots and runtimes is queued for the serving generation, which re-reads every pin when it runs. */
export type ConidiadSettlementMaintenance = {
  transactionId: string
  settled: 'activated' | 'rolled-back'
  candidateVersion: string
}

export function conidiadSettlementMaintenance(
  transaction: Pick<ConidiadActivateTransaction, 'transactionId' | 'candidateVersion'>,
  settled: ConidiadSettlementMaintenance['settled']
): ConidiadSettlementMaintenance {
  const { transactionId, candidateVersion } = transaction
  return { transactionId, settled, candidateVersion }
}

/** Journal first, then the record: a crash between the two is finished by recovery, never undone. */
export async function commitActivatedConidiadSlot(options: {
  slotOpts: ConidiadSlotOptions
  userDataPath: string
  intent: ConidiadPendingActivationIntent
  recordBefore: ConidiadActivationRecord
  snapshot: ConidiadStateSnapshot | null
  transaction: ConidiadActivateTransaction
  /** The base build a first cutover replaces; boot rollback returns to it only against this identity. */
  previousBase: ConidiadBaseIdentity | undefined
}): Promise<void> {
  const now = new Date()
  const recordAfter = withActivatedVersion(
    options.recordBefore,
    options.intent.candidateVersion,
    options.snapshot,
    now,
    options.intent.candidateAppVersion,
    options.previousBase
  )
  await writeConidiadActivationTransaction(
    options.slotOpts,
    withConidiadActivationCandidateReady(options.transaction, recordAfter, now)
  )
  await writeConidiadActivationRecord(options.slotOpts, recordAfter)
  // A notice from an earlier attempt at this version would contradict the commit.
  await clearConidiadUpdateFailureNotice(options.userDataPath).catch(() => undefined)
}

/**
 * The candidate never committed, so the snapshot is put back over anything it wrote, under the
 * profile's exclusive admission. If another owner is live or the restore cannot be done, fence,
 * journal and snapshot stay and nothing is started.
 */
export async function settleUnactivatedConidiadCandidate(options: {
  slotOpts: ConidiadSlotOptions
  userDataPath: string
  intent: ConidiadPendingActivationIntent
  transaction: ConidiadActivateTransaction
  incumbent: ConidiadSlotIdentity
  /** False while the candidate was never spawned, so there is no state to compare. */
  launched: boolean
  lock: ConidiadActivationLockControl
  why: string
}): Promise<{ restored: true } | { restored: false; reason: string }> {
  const { intent, transaction } = options
  const failure = await putTransactionIncumbentBack(
    supervisedConidiadRecoveryOptions({ ...options.slotOpts, userDataPath: options.userDataPath }),
    options.lock,
    {
      transactionStartedAt: transaction.startedAt,
      launchedVersion: options.launched ? intent.candidateVersion : null,
      incumbent: options.incumbent,
      restoreState: options.launched ? transaction.snapshot : null,
      candidateProcess: transaction.candidateProcess
    },
    // This run saw only its own child exit; whether anything else owns the profile is probed afresh.
    false
  )
  const reason = failure
    ? `Update to ${intent.candidateAppVersion} failed (${options.why}) and candidate slot ` +
      `${intent.candidateVersion} is stopped, but the previous build was not restored: ${failure} ` +
      `The activation fence, journal and snapshot ${transaction.snapshot.dirName} are retained.`
    : `Update to ${intent.candidateAppVersion} failed and was rolled back to ${intent.fromVersion}: ${options.why}`
  await writeConidiadUpdateFailureNotice(options.userDataPath, intent.candidateAppVersion, reason)
  return failure ? { restored: false, reason } : { restored: true }
}
