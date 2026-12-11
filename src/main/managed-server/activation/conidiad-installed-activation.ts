/** Journal durably before mutation so interrupted deploys can finish or recover. Release the fence only once the host is provably settled on one slot. */
import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { ConidiadDeployOptions, ConidiadDeployResult } from '../install/conidiad-remote-deploy'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { withActivatedVersion } from './conidiad-activation-record'
import {
  readConidiadActivationRecord,
  writeConidiadActivationRecord
} from './conidiad-activation-record-store'
import { launchAndJudgeConidiadSlot } from './conidiad-candidate-launch-verdict'
import { recountLostInProcessCount } from './conidiad-update-plan'
import {
  asksCandidateForLiveDaemons,
  censusForLockedRecord,
  countedLockedRecord,
  conidiadUpdatePlanner,
  type ConidiadUpdatePlan
} from './conidiad-activation-census'
import { runFencedStop } from './conidiad-fenced-stop'
import { CONIDIAD_LOG_FILENAME } from '../install/conidiad-remote-host-support'
import {
  CONIDIAD_SNAPSHOT_SPACE_INSUFFICIENT_CODE,
  conidiadSnapshotRoomRefusal
} from '../host-state/conidiad-snapshot-room'
import { conidiadSnapshotDirName } from '../host-state/conidiad-state-snapshot'
import { captureConidiadActivationSnapshot } from './conidiad-activation-snapshot-capture'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { computeLocalConidiadBuildHash } from '../install/conidiad-local-build-hash'
import { preflightConidiadCandidate } from './conidiad-candidate-preflight'
import type { ConidiadActivationLockControl } from './conidiad-activation-lock'
import type { ConidiadActivateTransaction } from './conidiad-activation-transaction'
import {
  createConidiadActivationTransaction,
  withConidiadActivationCandidateReady,
  withConidiadActivationIncumbentStopped,
  withConidiadActivationSnapshot
} from './conidiad-activation-transaction-transitions'
import { writeConidiadActivationTransaction } from './conidiad-activation-transaction-store'
import { execConidiadRemoteOr, withoutAbortSignal } from '../install/conidiad-remote-runtime-control'
import {
  initialConidiadActivationAdmissionCommand,
  parseInitialConidiadActivationAdmission
} from './conidiad-initial-activation-admission'
import {
  conidiadSlotDir,
  resolveConidiadSlotIdentity,
  type ConidiadSlotIdentity
} from './conidiad-recovery-slot'
import {
  restartAfterSnapshotFailure,
  restoreAfterRejectedCandidate,
  stopTransactionIncumbent
} from './conidiad-transaction-incumbent'
import { withConidiadLogTail } from '../install/conidiad-remote-log-tail'
import { conidiadCandidateLaunchFailureCode } from '../../conidiad/diagnostics/conidiad-host-unavailable'
import { errorMessage } from '../../../shared/errors/error-message'

type Outcome = Extract<ConidiadDeployResult, { outcome: 'installed-not-activated' }>

export const CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE = 'conidiad_activation_policy_refused'

export async function activateInstalledConidiad(
  options: ConidiadDeployOptions & { localConidiadDir: string },
  fullVersion: string,
  remoteDir: string,
  lock: ConidiadActivationLockControl
): Promise<ConidiadDeployResult> {
  const now = options.now ?? ((): Date => new Date())
  const notActivated = (
    code: string,
    reason: string,
    extra: { startCheckFailed?: true; forceable?: true } = {}
  ): Outcome => ({ outcome: 'installed-not-activated', fullVersion, code, reason, ...extra })
  const deferred = (defer: Extract<ConidiadUpdatePlan, { action: 'defer' }>): Outcome =>
    notActivated(defer.code, defer.reason, defer.forceable ? { forceable: true } : {})
  const record = await readConidiadActivationRecord(options)
  const planFor = conidiadUpdatePlanner(record, fullVersion, options.force)
  const census = censusForLockedRecord(options, record)
  let plan = planFor(census)
  if (plan.action === 'noop') {
    return { outcome: 'already-active', fullVersion }
  }
  const refusal = options.admitRecord?.(record, fullVersion)
  if (refusal) {
    return notActivated(CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE, refusal)
  }
  // Read the candidate's identity before any stop: a bundle without the Node launcher
  // (e.g. a standalone Bun build) must refuse here, while the incumbent still serves.
  let candidateBuildHash: string
  try {
    candidateBuildHash = computeLocalConidiadBuildHash(options.localConidiadDir)
  } catch (error) {
    return notActivated(
      'conidiad_candidate_identity_unreadable',
      `The ${fullVersion} bundle at ${options.localConidiadDir} has no readable launcher to prove ` +
        `which build a launch serves: ${errorMessage(error)} Nothing was stopped.`,
      { startCheckFailed: true }
    )
  }
  const asksCandidate = asksCandidateForLiveDaemons(census, options.force)
  if (
    plan.action === 'defer' &&
    !(asksCandidate && plan.code === 'conidiad_update_daemon_protocol_unverifiable')
  ) {
    return deferred(plan)
  }
  const preflight = await preflightConidiadCandidate(
    { ...options, remoteInstallDir: remoteDir, fullVersion },
    asksCandidate
  )
  if ('failure' in preflight) {
    return notActivated(preflight.code, preflight.failure, { startCheckFailed: true })
  }
  const { hostDaemonProtocols } = preflight
  plan = planFor(census, hostDaemonProtocols)
  if (plan.action === 'defer') {
    return deferred(plan)
  }

  let incumbent: ConidiadSlotIdentity | null = null
  if (record.active) {
    try {
      incumbent = await resolveConidiadSlotIdentity(options, record.active)
    } catch (error) {
      if (isUnconfirmedSshCommandTermination(error)) {
        throw error
      }
      return notActivated(
        'conidiad_incumbent_identity_unverifiable',
        `The active conidiad ${record.active} build identity could not be verified before ` +
          `stopping it: ${errorMessage(error)} Nothing was stopped.`
      )
    }
  } else {
    const admission = parseInitialConidiadActivationAdmission(
      await execConidiadRemoteOr(
        options,
        initialConidiadActivationAdmissionCommand(
          options.host,
          options.userDataDir,
          remoteDir,
          options.nodePath
        )
      )
    )
    if (admission.decision === 'defer') {
      return notActivated(admission.code, admission.reason)
    }
  }

  // Scan snapshot room before recount so slow scans cannot outdate stop admission.
  const roomless = await conidiadSnapshotRoomRefusal(options, record, fullVersion)
  if (roomless) {
    return notActivated(CONIDIAD_SNAPSHOT_SPACE_INSUFFICIENT_CODE, roomless)
  }

  const startedAt = now()
  let transaction: ConidiadActivateTransaction = createConidiadActivationTransaction({
    transactionId: randomUUID(),
    candidateVersion: fullVersion,
    appVersion: options.appVersion,
    recordBefore: record,
    snapshotDirName: conidiadSnapshotDirName(fullVersion, startedAt.getTime()),
    now: startedAt
  })
  const beginMutating = (): void => {
    lock.retainOnError()
    // After mutation starts, cancellation would strand a stopped host; finish or roll back.
    options = withoutAbortSignal(options)
  }
  if (incumbent) {
    // Recount immediately before stop; the initial census may predate a long upload.
    const fenced = await runFencedStop({
      recountCensus: () =>
        countedLockedRecord(options, record)
          ? options.recountCensus()
          : Promise.reject(new Error('not the incumbent this update counted')),
      releaseIncumbentAdmission: options.releaseIncumbentAdmission,
      now: () => now().getTime(),
      refuse: (recounted) => {
        const plan =
          recountLostInProcessCount(census, recounted) ?? planFor(recounted, hostDaemonProtocols)
        return plan.action === 'defer' ? deferred(plan) : null
      },
      prepare: () => writeConidiadActivationTransaction(options, transaction),
      stale: () =>
        notActivated(
          'conidiad_update_terminal_census_unavailable',
          'The terminal count went stale before the current server could be stopped, so nothing ' +
            'was stopped. Conidia will try the update again.'
        ),
      stop: () => {
        beginMutating()
        return stopTransactionIncumbent(options, incumbent, lock)
      },
      stopMayHaveBeenSent: (unstopped) => unstopped === null || unstopped.stopMayBeUnderway
    })
    if ('refused' in fenced) {
      return fenced.refused
    }
    if (fenced.stopped) {
      return notActivated(
        'conidiad_outgoing_stop_incomplete',
        `${fenced.stopped.reason} No snapshot was taken and the candidate was not started. Conidia ` +
          'requires matching runtime readiness before signaling an incumbent and confirmed exit ' +
          'before snapshotting.'
      )
    }
  } else {
    await writeConidiadActivationTransaction(options, transaction)
    beginMutating()
  }
  transaction = withConidiadActivationIncumbentStopped(transaction, now())
  await writeConidiadActivationTransaction(options, transaction)

  const captured = await captureConidiadActivationSnapshot(options, transaction, record)
  if (captured.state === 'failed') {
    const { reason } = captured
    const restarted = incumbent
      ? ` The incumbent was stopped before snapshotting; ${await restartAfterSnapshotFailure(options, incumbent, lock)}`
      : ''
    throw new Error(
      `Could not snapshot ${options.userDataDir} before activating ${fullVersion}` +
        `${reason ? `: ${reason}` : ''}. Conidia's persisted state carries no schema version, so ` +
        'without a snapshot a rollback has no way back. Refusing to activate. Fix what stops ' +
        `the copy (often a full disk or quota on ${conidiadRemoteBaseDir(options.host, options.remoteHome)}), ` +
        `then reconnect.${restarted}`
    )
  }
  const { snapshot } = captured
  transaction = withConidiadActivationSnapshot(transaction, captured.state, now())
  await writeConidiadActivationTransaction(options, transaction)

  const { verdict, launchError } = await launchAndJudgeConidiadSlot(options, {
    remoteInstallDir: remoteDir,
    fullVersion,
    buildHash: candidateBuildHash
  })
  if (verdict.decision === 'reject') {
    const [code, reason] =
      launchError === undefined
        ? [verdict.code, verdict.reason]
        : [
            conidiadCandidateLaunchFailureCode(launchError),
            `The candidate failed while starting: ${errorMessage(launchError)}`
          ]
    const restored = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: conidiadSlotDir(options, transaction.candidateVersion),
      launchedVersion: transaction.candidateVersion,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: transaction.snapshot
    })
    const located =
      `${reason} Candidate stderr is at ` +
      `${joinRemotePath(options.host, remoteDir, CONIDIAD_LOG_FILENAME)}. ${restored}`
    return notActivated(code, await withConidiadLogTail(options, remoteDir, located), {
      startCheckFailed: true
    })
  }

  const recordAfter = withActivatedVersion(record, fullVersion, snapshot, now(), options.appVersion)
  transaction = withConidiadActivationCandidateReady(transaction, recordAfter, now())
  await writeConidiadActivationTransaction(options, transaction)
  await writeConidiadActivationRecord(options, recordAfter)
  return { outcome: 'installed-and-activated', fullVersion, verdict }
}
