/** Restore changed state only after proven slot exit and operator consent: a launched RPC server may have created terminals the stopped host cannot census, making the snapshot stale. Use the same rule for failure and crash recovery. */
import { execConidiadStateMutation } from '../host-state/conidiad-state-mutation-exec'
import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'
import type { ServeReadiness } from '../../server/serve-readiness'
import { RELAY_REMOTE_DIR } from '../install/remote-install-root'
import { CONIDIAD_STATE_SNAPSHOT_DIR } from './conidiad-activation-record'
import type { ConidiadSnapshotVerdict } from './conidiad-activation-transaction'
import type {
  ConidiadCandidateProcess,
  ConidiadCandidateStop
} from './conidiad-foreground-candidate-process'
import {
  clearConidiadStateSnapshotMembersCommand,
  compareConidiadStateSnapshotCommand,
  conidiadSnapshotIsUnchanged,
  parseConidiadSnapshotRestore,
  restoreConidiadStateSnapshotCommand
} from '../host-state/conidiad-state-snapshot'
import { execConidiadRemote } from '../install/conidiad-remote-runtime-control'
import {
  dataRootOwnerAdmission,
  ensureConidiadSlotServing,
  launchConidiadSlot,
  quiesceInterruptedConidiadSlot,
  type ConidiadSlotIdentity,
  type ConidiadSlotOptions
} from './conidiad-recovery-slot'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { CONIDIAD_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'

export type ConidiadIncumbentRecoveryOptions = ConidiadSlotOptions & {
  /** The operator accepted restoring the snapshot over state a launched build changed. */
  acceptChangedState?: boolean
  /** A foreground supervisor starts the recovered slot itself. */
  skipIncumbentLaunch?: boolean
  /** The base tarball a first standalone cutover replaced; resolved only when an undo needs it. */
  fallbackIncumbent?: () => Promise<ConidiadSlotIdentity | null>
  /** Stops the journaled foreground candidate, and only that process, before a transaction is reconciled. */
  stopForegroundCandidate?: (candidate: ConidiadCandidateProcess) => Promise<ConidiadCandidateStop>
  /** True only while that journaled foreground candidate is the last owner the state had: nothing but its start can have changed it. */
  changedOnlyByCandidate?: (candidate: ConidiadCandidateProcess) => Promise<boolean>
  /** Excludes every other reader and writer of the state while it is checked and replaced. */
  holdExclusiveState?: <T>(run: () => Promise<T>) => Promise<T>
}

type ConidiadIncumbentRecovery =
  | { outcome: 'restored'; readiness: ServeReadiness | null }
  | { outcome: 'refused'; verdict: 'live' | 'unverifiable'; code: string; reason: string }

export function conidiadSnapshotPath(options: ConidiadSlotOptions, dirName: string): string {
  return joinRemotePath(
    options.host,
    options.remoteHome,
    RELAY_REMOTE_DIR,
    CONIDIAD_STATE_SNAPSHOT_DIR,
    dirName
  )
}

/** Unverifiable steps throw so the caller retains the fence. */
export async function recoverConidiadIncumbent(
  options: ConidiadIncumbentRecoveryOptions,
  input: {
    transactionStartedAt: string
    launchedVersion: string | null
    incumbent: ConidiadSlotIdentity | null
    restoreState: ConidiadSnapshotVerdict | null
    /** Rollback may restore a different snapshot from the launched slot's starting state. */
    launchedFromState?: ConidiadSnapshotVerdict | null
    /** This run itself proved both slots exited, so no fresh liveness probe is needed. */
    slotsProvenExited?: boolean
    candidateProcess?: ConidiadCandidateProcess
  }
): Promise<ConidiadIncumbentRecovery> {
  // With no state to check or replace there is nothing to exclude anyone from.
  const hold = (input.restoreState && options.holdExclusiveState) || ((run) => run())
  // The ownership probe and the replacement share one hold, so no owner can arrive between them.
  const refusal = await hold(async () => {
    const quiescence =
      input.slotsProvenExited || !input.restoreState
        ? 'exited'
        : await quiesceInterruptedConidiadSlot(options, input.launchedVersion, input.incumbent)
    // With no incumbent there is no older reader to protect; the record names nothing to serve.
    if (quiescence === 'exited' && input.restoreState && input.incumbent) {
      // Slot PID files say nothing about a foreground server, so the profile's own owner records must be clear.
      const owner = options.holdExclusiveState
        ? await dataRootOwnerAdmission(options, input.incumbent.remoteDir)
        : null
      if (owner && owner.decision !== 'proceed') {
        return {
          outcome: 'refused',
          verdict: 'live',
          code: owner.code,
          reason: owner.reason
        } as const
      }
      const decision = input.launchedVersion
        ? await decideChangedStateRestore(
            options,
            input.launchedFromState ?? input.restoreState,
            input.candidateProcess
          )
        : 'restore'
      if (decision !== 'restore' && decision !== 'unchanged') {
        return decision
      }
      // A launched slot that left its starting state untouched still sits on a root to replace.
      if (decision === 'restore' || input.launchedFromState) {
        await restoreState(options, input.restoreState)
      }
    }
    return null
  })
  if (refusal) {
    return refusal
  }
  if (!input.incumbent || options.skipIncumbentLaunch) {
    return { outcome: 'restored', readiness: null }
  }
  return {
    outcome: 'restored',
    readiness: input.slotsProvenExited
      ? await launchConidiadSlot(options, input.incumbent)
      : await ensureConidiadSlotServing(options, input.incumbent)
  }
}

async function decideChangedStateRestore(
  options: ConidiadIncumbentRecoveryOptions,
  state: ConidiadSnapshotVerdict,
  candidate: ConidiadCandidateProcess | undefined
): Promise<'unchanged' | 'restore' | Extract<ConidiadIncumbentRecovery, { outcome: 'refused' }>> {
  if (state.state === 'captured') {
    const snapshotDir = conidiadSnapshotPath(options, state.dirName)
    // A lost read-only comparison can conservatively mean changed.
    const comparison = await execConidiadRemote(
      options,
      compareConidiadStateSnapshotCommand(
        options.host,
        options.userDataDir,
        snapshotDir,
        conidiadRemoteBaseDir(options.host, options.remoteHome)
      )
    ).catch(() => '')
    if (conidiadSnapshotIsUnchanged(comparison)) {
      return 'unchanged'
    }
  }
  // An uncommitted foreground candidate served nobody, so what it alone wrote needs no consent to discard.
  if (
    options.acceptChangedState ||
    (candidate && (await options.changedOnlyByCandidate?.(candidate)))
  ) {
    return 'restore'
  }
  const retained =
    state.state === 'captured' ? ` at ${conidiadSnapshotPath(options, state.dirName)}` : ''
  return {
    outcome: 'refused',
    verdict: 'unverifiable',
    code: CONIDIAD_RECOVERY_CHANGED_STATE_CODE,
    reason:
      'The launched build is stopped, but it changed profile state (or the change could not be ' +
      'checked), so the previous build was not restarted against it and this host serves ' +
      'nothing. Recover to restore the prelaunch snapshot' +
      `${retained} and restart the previous build; terminals the launched build started keep ` +
      'running but drop out of the restored state.'
  }
}

async function restoreState(options: ConidiadSlotOptions, state: ConidiadSnapshotVerdict): Promise<void> {
  if (state.state === 'pending') {
    throw new Error('The interrupted transaction has no durable snapshot verdict.')
  }
  const command =
    state.state === 'captured'
      ? restoreConidiadStateSnapshotCommand(
          options.host,
          options.userDataDir,
          conidiadSnapshotPath(options, state.dirName),
          conidiadRemoteBaseDir(options.host, options.remoteHome)
        )
      : clearConidiadStateSnapshotMembersCommand(
          options.host,
          options.userDataDir,
          conidiadRemoteBaseDir(options.host, options.remoteHome)
        )
  const restored = parseConidiadSnapshotRestore(await execConidiadStateMutation(options, command))
  if (restored !== 'restored') {
    throw new Error(`The prelaunch state could not be restored (${restored}).`)
  }
}
