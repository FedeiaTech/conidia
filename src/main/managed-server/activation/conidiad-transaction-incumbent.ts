import type { ConidiadActivationLockControl } from './conidiad-activation-lock'
import type { ConidiadSnapshotVerdict } from './conidiad-activation-transaction'
import type { ConidiadCandidateProcess } from './conidiad-foreground-candidate-process'
import { conidiadStopFreedTheHost } from '../install/conidiad-remote-process-control'
import { withoutAbortSignal } from '../install/conidiad-remote-runtime-control'
import {
  launchConidiadSlot,
  stopConidiadSlot,
  CONIDIAD_SLOT_STOP_WAIT_SECONDS,
  type ConidiadSlotIdentity,
  type ConidiadSlotOptions
} from './conidiad-recovery-slot'
import {
  recoverConidiadIncumbent,
  type ConidiadIncumbentRecoveryOptions
} from './conidiad-incumbent-recovery'
import { errorMessage } from '../../../shared/errors/error-message'

/** Return null on proven exit; otherwise retain the fence when a delivered stop may still change the host. */
export async function stopTransactionIncumbent(
  options: ConidiadSlotOptions,
  incumbent: ConidiadSlotIdentity,
  lock: ConidiadActivationLockControl
): Promise<{ reason: string; stopMayBeUnderway: boolean } | null> {
  const stopped = await stopConidiadSlot(options, incumbent.remoteDir, false)
  if (conidiadStopFreedTheHost(stopped)) {
    return null
  }
  // Only a stop that may have been delivered can still change the host; otherwise nothing happened.
  const stopMayBeUnderway = stopped === 'still-running' || stopped === 'unconfirmed'
  if (stopMayBeUnderway) {
    lock.retain()
  }
  return {
    reason:
      `Could not verify that conidiad ${incumbent.version} exited within ` +
      `${CONIDIAD_SLOT_STOP_WAIT_SECONDS}s (${stopped}).`,
    stopMayBeUnderway
  }
}

export async function restartAfterSnapshotFailure(
  options: ConidiadSlotOptions,
  incumbent: ConidiadSlotIdentity,
  lock: ConidiadActivationLockControl
): Promise<string> {
  try {
    await launchConidiadSlot(withoutAbortSignal(options), incumbent)
    lock.recovered()
    return `conidiad ${incumbent.version} was restarted and is serving again.`
  } catch (error) {
    lock.retain()
    return `restarting conidiad ${incumbent.version} failed: ${errorMessage(error)} This host requires recovery.`
  }
}

/** Restore changed state and incumbent only after both slots prove exit; refusal retains the fence. */
export async function putTransactionIncumbentBack(
  options: ConidiadIncumbentRecoveryOptions,
  lock: ConidiadActivationLockControl,
  input: {
    transactionStartedAt: string
    launchedVersion: string | null
    incumbent: ConidiadSlotIdentity | null
    restoreState: ConidiadSnapshotVerdict | null
    launchedFromState?: ConidiadSnapshotVerdict | null
    candidateProcess?: ConidiadCandidateProcess
  },
  /** False when the caller saw only its own child exit: the slots are then probed again. */
  slotsProvenExited = true
): Promise<string | null> {
  try {
    const recovery = await recoverConidiadIncumbent(withoutAbortSignal(options), {
      ...input,
      slotsProvenExited
    })
    if (recovery.outcome === 'refused') {
      lock.retain()
      return recovery.reason
    }
    lock.recovered()
    return null
  } catch (error) {
    lock.retain()
    return `Restoring the previous version failed: ${errorMessage(error)} This host requires recovery.`
  }
}

/** Stop the rejected candidate before safely restoring incumbent state. */
export async function restoreAfterRejectedCandidate(
  options: ConidiadSlotOptions,
  lock: ConidiadActivationLockControl,
  input: {
    launchedDir: string
    launchedVersion: string
    transactionStartedAt: string
    incumbent: ConidiadSlotIdentity | null
    restoreState: ConidiadSnapshotVerdict | null
    launchedFromState?: ConidiadSnapshotVerdict | null
  }
): Promise<string> {
  const { launchedDir, ...restore } = input
  const stopped = await stopConidiadSlot(withoutAbortSignal(options), launchedDir, true).catch(
    (error: unknown) => `unverifiable: ${errorMessage(error)}`
  )
  if (stopped !== 'stopped' && stopped !== 'already-exited') {
    lock.retain()
    return (
      `conidiad ${input.launchedVersion} could not be confirmed stopped (${stopped}), so nothing ` +
      'was restored over state it may still own. This host requires recovery.'
    )
  }
  const failure = await putTransactionIncumbentBack(options, lock, restore)
  return (
    failure ??
    (input.incumbent
      ? `conidiad ${input.incumbent.version} was restarted and is serving again.`
      : 'No previous version was active, so this host is now serving nothing.')
  )
}
