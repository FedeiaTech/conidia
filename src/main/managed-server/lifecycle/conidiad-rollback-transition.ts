import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { ConidiadRollbackOptions, ConidiadRollbackResult } from '../install/conidiad-remote-rollback'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { withRolledBackVersion } from '../activation/conidiad-activation-record'
import { writeConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import { launchAndJudgeConidiadSlot } from '../activation/conidiad-candidate-launch-verdict'
import { assessConidiadRollback } from './conidiad-rollback-safety'
import { CONIDIAD_LOG_FILENAME } from '../install/conidiad-remote-host-support'
import {
  captureConidiadStateSnapshotCommand,
  conidiadRollbackRescueDirName,
  parseConidiadSnapshotCapture,
  parseConidiadSnapshotPresence,
  parseConidiadSnapshotRestore,
  probeConidiadStateSnapshotCommand,
  restoreConidiadStateSnapshotCommand
} from '../host-state/conidiad-state-snapshot'
import {
  newestStateMtimeCommand,
  parseNewestStateMtimeSeconds
} from '../host-state/conidiad-state-newest-mtime'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import type { ConidiadActivationLockControl } from '../activation/conidiad-activation-lock'
import {
  rollbackStartingState,
  type ConidiadRollbackTransaction
} from '../activation/conidiad-activation-transaction'
import {
  createConidiadRollbackTransaction,
  withConidiadRollbackPhase,
  withConidiadRollbackRescue
} from '../activation/conidiad-activation-transaction-transitions'
import { writeConidiadActivationTransaction } from '../activation/conidiad-activation-transaction-store'
import {
  ROLLBACK_STALE_COUNT,
  rollbackLiveChatRefusal,
  rollbackRecountRefusal
} from './conidiad-rollback-admission'
import { createConidiadManagedStopRequest } from './conidiad-managed-remote-stop'
import { runFencedStop } from '../activation/conidiad-fenced-stop'
import { execConidiadRemoteOr, withoutAbortSignal } from '../install/conidiad-remote-runtime-control'
import { execConidiadStateMutationOr } from '../host-state/conidiad-state-mutation-exec'
import {
  conidiadSlotDir,
  resolveConidiadSlotIdentity,
  type ConidiadSlotIdentity
} from '../activation/conidiad-recovery-slot'
import { conidiadSnapshotPath } from '../activation/conidiad-incumbent-recovery'
import {
  putTransactionIncumbentBack,
  restoreAfterRejectedCandidate
} from '../activation/conidiad-transaction-incumbent'
import {
  readConidiadRollbackBarrierTarget,
  rollbackBarrierRefusal,
  stopIncumbentBehindTerminalBarrier
} from './conidiad-rollback-terminal-barrier'
import { withConidiadLogTail } from '../install/conidiad-remote-log-tail'
import { errorMessage } from '../../../shared/errors/error-message'

async function stateWritesSinceActivation(options: ConidiadRollbackOptions): Promise<boolean | null> {
  const activatedAtSeconds = Math.floor(Date.parse(options.record.activatedAt ?? '') / 1000)
  if (!Number.isFinite(activatedAtSeconds)) {
    return null
  }
  const newest = parseNewestStateMtimeSeconds(
    await execConidiadRemoteOr(
      options,
      newestStateMtimeCommand(
        options.host,
        options.userDataDir,
        conidiadRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  return newest === null ? null : newest >= activatedAtSeconds
}

export async function rollbackConidiadLocked(
  options: ConidiadRollbackOptions,
  lock: ConidiadActivationLockControl
): Promise<ConidiadRollbackResult> {
  const liveChats = rollbackLiveChatRefusal(options.census)
  if (liveChats) {
    return liveChats
  }
  const now = options.now ?? ((): Date => new Date())
  const snapshot = options.record.snapshot
  const presence = snapshot
    ? parseConidiadSnapshotPresence(
        await execConidiadRemoteOr(
          options,
          probeConidiadStateSnapshotCommand(
            options.host,
            conidiadSnapshotPath(options, snapshot.dirName),
            conidiadRemoteBaseDir(options.host, options.remoteHome)
          )
        )
      )
    : 'absent'
  const safety = assessConidiadRollback({
    record: options.record,
    snapshotPresent: presence === 'unverifiable' ? null : presence === 'present',
    census: options.census,
    targetDaemonProtocol: options.targetDaemonProtocol,
    stateWritesSinceActivation: await stateWritesSinceActivation(options)
  })
  if (safety.safety === 'unsafe') {
    return { outcome: 'refused', code: safety.code, reason: safety.reason }
  }
  if (!snapshot || !options.record.active) {
    return {
      outcome: 'refused',
      code: 'conidiad_rollback_no_active',
      reason: 'No conidiad version is active on this host, so there is nothing to roll back from.'
    }
  }
  let incumbent: ConidiadSlotIdentity
  try {
    incumbent = await resolveConidiadSlotIdentity(options, options.record.active)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      outcome: 'refused',
      code: 'conidiad_rollback_active_identity_unverifiable',
      reason: `The active conidiad identity could not be verified: ${errorMessage(error)} Nothing was changed.`
    }
  }

  const barrierTarget = await readConidiadRollbackBarrierTarget(options, incumbent.version)
  if (barrierTarget.state === 'refused') {
    return { outcome: 'refused', code: barrierTarget.code, reason: barrierTarget.reason }
  }
  const startedAt = now()
  let transaction: ConidiadRollbackTransaction = createConidiadRollbackTransaction({
    transactionId: randomUUID(),
    incumbentVersion: incumbent.version,
    targetVersion: safety.target,
    recordBefore: options.record,
    recordAfter: withRolledBackVersion(options.record, startedAt),
    rescueDirName: conidiadRollbackRescueDirName(incumbent.version, startedAt.getTime()),
    now: startedAt
  })
  const fenced = await runFencedStop({
    admissionFenceId: barrierTarget.fencedManagedStop ? transaction.transactionId : undefined,
    recountCensus: options.recountCensus,
    releaseIncumbentAdmission: options.releaseIncumbentAdmission,
    now: () => now().getTime(),
    refuse: (census) => rollbackRecountRefusal(census, barrierTarget.fencedManagedStop),
    prepare: (deadline) => {
      if (deadline !== undefined) {
        lock.retainOnError()
        transaction = {
          ...transaction,
          stopRequest: createConidiadManagedStopRequest(
            barrierTarget.context,
            transaction.transactionId,
            deadline
          )
        }
      }
      return writeConidiadActivationTransaction(options, transaction)
    },
    stale: () => ROLLBACK_STALE_COUNT,
    stop: (stillFenced) => {
      lock.retainOnError()
      // Cancellation after mutation could strand a stopped host; finish or recover instead.
      options = withoutAbortSignal(options)
      // Pre-lock census can go stale; the fenced stop supplies the terminal-safety proof.
      return stopIncumbentBehindTerminalBarrier(
        options,
        transaction.stopRequest ??
          createConidiadManagedStopRequest(barrierTarget.context, transaction.transactionId),
        stillFenced
      )
    },
    // Withdrawn stops leave the incumbent serving and needing admission reopened.
    stopMayHaveBeenSent: (barrier) => barrier.state !== 'withdrawn'
  })
  if ('refused' in fenced) {
    return fenced.refused
  }
  const blocked = rollbackBarrierRefusal(fenced.stopped)
  if (blocked) {
    if (blocked.retainFence) {
      lock.retain()
    }
    const recovered = blocked.restartIncumbent
      ? ` ${await putIncumbentBack(options, lock, transaction, incumbent)}`
      : ''
    return { outcome: blocked.outcome, code: blocked.code, reason: blocked.reason + recovered }
  }
  transaction = withConidiadRollbackPhase(transaction, 'incumbent-stopped', now())
  await writeConidiadActivationTransaction(options, transaction)

  const rescue = parseConidiadSnapshotCapture(
    await execConidiadStateMutationOr(
      options,
      captureConidiadStateSnapshotCommand(
        options.host,
        options.userDataDir,
        conidiadSnapshotPath(options, transaction.rescue.dirName),
        conidiadRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (rescue === 'failed') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'conidiad_rollback_rescue_snapshot_failed',
      reason:
        'The current state could not be preserved in a rescue snapshot, so the data root was ' +
        `not replaced. ${recovered}`
    }
  }
  transaction = withConidiadRollbackRescue(transaction, rescue, now())
  await writeConidiadActivationTransaction(options, transaction)

  // Restore before launching: older builds must never load newer state.
  const restored = parseConidiadSnapshotRestore(
    await execConidiadStateMutationOr(
      options,
      restoreConidiadStateSnapshotCommand(
        options.host,
        options.userDataDir,
        conidiadSnapshotPath(options, snapshot.dirName),
        conidiadRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (restored !== 'restored') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'conidiad_rollback_restore_failed',
      reason: `The pre-activation snapshot could not be restored (${restored}). ${recovered}`
    }
  }
  transaction = withConidiadRollbackPhase(transaction, 'rollback-state-restored', now())
  await writeConidiadActivationTransaction(options, transaction)

  const targetDir = conidiadSlotDir(options, safety.target)
  const { verdict, launchError } = await launchAndJudgeConidiadSlot(options, {
    remoteInstallDir: targetDir,
    fullVersion: safety.target,
    buildHash: options.targetBuildHash
  })
  if (verdict.decision === 'reject') {
    const reason =
      launchError === undefined
        ? verdict.reason
        : `It failed while starting: ${errorMessage(launchError)}`
    const recovered = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: targetDir,
      launchedVersion: safety.target,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: rescueVerdict(transaction),
      launchedFromState: rollbackStartingState(transaction)
    })
    return {
      outcome: 'failed',
      code: launchError === undefined ? verdict.code : 'conidiad_rollback_target_launch_failed',
      reason: await withConidiadLogTail(
        options,
        targetDir,
        `The rollback target ${safety.target} did not come up healthy: ${reason} ${recovered} ` +
          `Its stderr is at ${joinRemotePath(options.host, targetDir, CONIDIAD_LOG_FILENAME)}.`
      )
    }
  }

  // Until target readiness is proven, active must still identify the recoverable incumbent.
  transaction = withConidiadRollbackPhase(transaction, 'target-ready', now())
  await writeConidiadActivationTransaction(options, transaction)
  await writeConidiadActivationRecord(options, transaction.recordAfter)
  return {
    outcome: 'rolled-back',
    target: safety.target,
    discarded: safety.safety === 'lossy' ? safety.discards : [],
    verdict
  }
}

type RestoreState = Parameters<typeof putTransactionIncumbentBack>[2]['restoreState']

function rescueVerdict(transaction: ConidiadRollbackTransaction): RestoreState {
  return transaction.rescue.state === 'pending' ? null : transaction.rescue
}

async function putIncumbentBack(
  options: ConidiadRollbackOptions,
  lock: ConidiadActivationLockControl,
  transaction: ConidiadRollbackTransaction,
  incumbent: ConidiadSlotIdentity
): Promise<string> {
  const failure = await putTransactionIncumbentBack(options, lock, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: null,
    incumbent,
    restoreState: rescueVerdict(transaction)
  })
  return failure ?? `conidiad ${incumbent.version} was restored and is serving again.`
}
