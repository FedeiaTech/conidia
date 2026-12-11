// Keep claims, tunnels and registration until the host proves server exit.
import type {
  ConidiadManagedCancelStopResult,
  ConidiadManagedForgetResult,
  ConidiadManagedStopResult
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import type { ConidiadDaemonRetirementVerdict } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { removeManagedConidiadEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-conidiad-store'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { findManagedSshTwin } from '../../../shared/remote-runtime/host-catalog/runtime-environment-host-key-match'
import type {
  KnownRuntimeEnvironment,
  ConidiadSshDeploymentLink
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { recoverInterruptedConidiadActivation } from '../activation/conidiad-activation-recovery'
import { withStaleConidiadActivationRecoveryLock } from '../activation/conidiad-activation-lock'
import { readConidiadActivationTransaction } from '../activation/conidiad-activation-transaction-store'
import { reconcileConidiadDecommission } from './conidiad-decommission-recovery'
import { cancelRemoteConidiadManagedStop } from './conidiad-managed-remote-stop'
import {
  managedConidiadSlot,
  requireManagedConidiadInfrastructure,
  resolveLinkedConidiadContext
} from './conidiad-managed-runtime-context'
import { closeConidiadManagedTunnel, ensureConidiadManagedTunnel } from './conidiad-managed-tunnel'
import { clearManagedConidiadUpdateDeferral } from './conidiad-managed-update-deferrals'
import { removeConidiadMigrationJournalsForDestination } from '../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import { decommissionRemoteConidiad } from '../install/conidiad-remote-decommission'
import { withManagedConidiadLifecycle } from './conidiad-managed-lifecycle'
import { collectManagedTerminalCensus } from './conidiad-terminal-census-client'
import { RemoteInstallLockBusyError } from '../install/remote-install-lock'

type ManagedConidiadStopPolicy = {
  isActiveEnvironment: (environmentId: string) => boolean
  retireLocalState: (environmentId: string) => Promise<void> | void
  /** Runs inside the host's lifecycle, so a Connect queued behind the unlink still wins. */
  releaseHostTransport: (sshTargetId: string) => Promise<void>
}

type Refusal = Extract<ConidiadManagedStopResult, { outcome: 'refused' }>
type Stopped = { version: string | null; retirement: ConidiadDaemonRetirementVerdict | null }

function refuse(verdict: Refusal['verdict'], code: string, reason: string): Refusal {
  return { outcome: 'refused', verdict, code, reason }
}

export async function stopManagedConidiadEnvironment(
  userDataPath: string,
  args: { selector: string; signal?: AbortSignal },
  policy: ManagedConidiadStopPolicy
): Promise<ConidiadManagedStopResult> {
  return await withManagedConidiadLifecycle(userDataPath, args.selector, async (managed) => {
    const { environment, deployment } = managed
    if (policy.isActiveEnvironment(environment.id)) {
      return refuse(
        'live',
        'conidiad_stop_active_environment',
        'This server is the default host for new projects. Make another host the default in Remote Conidia servers settings before stopping it.'
      )
    }
    const stopped = await stopRemote(userDataPath, environment, deployment, args.signal)
    if ('outcome' in stopped) {
      return stopped
    }
    await unlinkEnvironmentLocally(userDataPath, environment, deployment, policy)
    return {
      outcome: 'unlinked',
      verdict: 'exited',
      environmentId: environment.id,
      sshTargetId: deployment.sshTargetId,
      stoppedVersion: stopped.version,
      retirement: stopped.retirement
    }
  })
}

/** Forget local state without assuming host exit; later connects may relink a still-running server. */
export async function forgetManagedConidiadEnvironment(
  userDataPath: string,
  args: { selector: string },
  policy: ManagedConidiadStopPolicy
): Promise<ConidiadManagedForgetResult> {
  return await withManagedConidiadLifecycle(userDataPath, args.selector, (managed) =>
    forgetLinkedEnvironment(userDataPath, managed, policy)
  )
}

/** Forget one of two saved entries for one managed server; the other keeps managing it, so the host is not contacted. */
export async function forgetRedundantManagedConidiadEnvironment(
  userDataPath: string,
  args: { selector: string },
  policy: ManagedConidiadStopPolicy
): Promise<ConidiadManagedForgetResult> {
  return await withManagedConidiadLifecycle(userDataPath, args.selector, async (managed) => {
    // Checked in the queue and unlinked in the same tick, so two Removes cannot each count the other as the twin.
    if (!findManagedSshTwin(await listEnvironments(userDataPath), managed.environment)) {
      return refuse(
        'live',
        'conidiad_forget_no_managed_twin',
        'No other saved entry manages this server anymore, so removing this one would leave it unmanaged. Stop it instead.'
      )
    }
    return forgetLinkedEnvironment(userDataPath, managed, policy)
  })
}

async function forgetLinkedEnvironment(
  userDataPath: string,
  {
    environment,
    deployment
  }: { environment: KnownRuntimeEnvironment; deployment: ConidiadSshDeploymentLink },
  policy: ManagedConidiadStopPolicy
): Promise<ConidiadManagedForgetResult> {
  if (policy.isActiveEnvironment(environment.id)) {
    return refuse(
      'live',
      'conidiad_forget_active_environment',
      'This server is the default host for new projects. Make another host the default in Remote Conidia servers settings before forgetting it.'
    )
  }
  await unlinkEnvironmentLocally(userDataPath, environment, deployment, policy)
  return {
    outcome: 'forgotten',
    verdict: 'unverifiable',
    environmentId: environment.id,
    sshTargetId: deployment.sshTargetId
  }
}

async function stopRemote(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  deployment: ConidiadSshDeploymentLink,
  signal?: AbortSignal,
  retried = false
): Promise<Stopped | Refusal> {
  const context = await resolveLinkedConidiadContext(environment, deployment, signal)
  const slot = managedConidiadSlot(context, deployment.remotePort, signal)
  const transaction = await readConidiadActivationTransaction(slot)
  if (transaction?.operation === 'decommission') {
    // Resume the exact interrupted stop from its journal.
    const recovered = await recoverInterruptedConidiadActivation(slot)
    if (recovered.outcome === 'recovered' && recovered.activeVersion === null) {
      return { version: transaction.activeVersion, retirement: null }
    }
    if (recovered.outcome === 'refused') {
      return refuse(recovered.verdict, recovered.code, recovered.reason)
    }
    if (recovered.outcome === 'pending') {
      return refuse('unverifiable', recovered.code, recovered.reason)
    }
    // Another run may settle recovery first; restart from its resulting record.
    if (recovered.outcome === 'none') {
      return retried
        ? refuse(
            'unverifiable',
            'conidiad_stop_journal_changed',
            'Another run on this server changed its stop while this one waited. Refresh and retry.'
          )
        : stopRemote(userDataPath, environment, deployment, signal, true)
    }
    return refuse(
      'live',
      'conidiad_stop_withdrawn',
      'The interrupted stop was withdrawn and the server keeps serving. Stop it again.'
    )
  }
  if (transaction) {
    return refuse(
      'unverifiable',
      'conidiad_activation_recovery_required',
      'An earlier update on this server was interrupted. Recover it before stopping.'
    )
  }
  const record = context.activationRecord
  if (!record.active) {
    return { version: null, retirement: null }
  }
  const census = await collectManagedTerminalCensus(userDataPath, environment, record)
  const result = await decommissionRemoteConidiad({
    ...slot,
    record,
    census,
    fencedCensus: (options) =>
      collectManagedTerminalCensus(userDataPath, environment, record, undefined, options)
  })
  if (result.outcome === 'refused') {
    return refuse(result.verdict, result.code, result.reason)
  }
  return { version: result.version, retirement: result.retirement }
}

async function unlinkEnvironmentLocally(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  deployment: ConidiadSshDeploymentLink,
  policy: ManagedConidiadStopPolicy
): Promise<void> {
  // Remove registration before releasing claims so crashes leave a resumable hidden target.
  await removeManagedConidiadEnvironment(userDataPath, environment.id)
  await policy.retireLocalState(environment.id)
  await closeConidiadManagedTunnel(environment.id)
  const { claims } = requireManagedConidiadInfrastructure()
  claims.releaseForUserRemoval(deployment.sshTargetId, environment.id)
  clearManagedConidiadUpdateDeferral(environment.id)
  await claims.flush()
  // Clear journals after the fence; stale leftovers are recoverable on later conversion.
  removeConidiadMigrationJournalsForDestination(userDataPath, deployment.sshTargetId, environment.id)
  // No server serves the host now, and an unserved host never stays connected.
  await policy.releaseHostTransport(deployment.sshTargetId)
}

export async function cancelManagedConidiadStop(
  userDataPath: string,
  args: { selector: string; signal?: AbortSignal }
): Promise<ConidiadManagedCancelStopResult> {
  return await withManagedConidiadLifecycle(userDataPath, args.selector, async (managed) => {
    const { environment, deployment } = managed
    const context = await resolveLinkedConidiadContext(environment, deployment, args.signal)
    const slot = managedConidiadSlot(context, deployment.remotePort, args.signal)
    let result: ConidiadManagedCancelStopResult
    try {
      result = await withStaleConidiadActivationRecoveryLock(slot, async (lock) => {
        const transaction = await readConidiadActivationTransaction(slot)
        if (transaction?.operation !== 'decommission') {
          if (transaction) {
            lock.retain()
          }
          return { outcome: 'none' }
        }
        if (transaction.phase === 'process-exited') {
          lock.retain()
          return { outcome: 'already-stopped' }
        }
        if (transaction.request) {
          const cancellation = await cancelRemoteConidiadManagedStop(slot, transaction.request)
          if (cancellation.outcome !== 'canceled') {
            lock.retain()
            return {
              outcome: 'refused',
              verdict: 'live',
              code: 'conidiad_stop_already_dispatched',
              reason: 'conidiad already acted on the stop and is shutting down; it cannot be canceled.'
            }
          }
        }
        const kept = await reconcileConidiadDecommission(slot, {
          action: 'keep-serving',
          version: transaction.activeVersion
        })
        if (kept.outcome !== 'recovered' || !kept.activeVersion) {
          lock.retain()
          return {
            outcome: 'refused',
            verdict: 'unverifiable',
            code: 'conidiad_stop_cancel_unverifiable',
            reason: 'The stop was withdrawn but the server could not be shown to be serving.'
          }
        }
        return { outcome: 'canceled', activeVersion: kept.activeVersion }
      })
    } catch (error) {
      if (error instanceof RemoteInstallLockBusyError) {
        return {
          outcome: 'refused',
          verdict: 'unverifiable',
          code: 'conidiad_stop_still_running',
          reason: 'A stop on this server may still be running. Retry after it settles.'
        }
      }
      throw error
    }
    if (result.outcome === 'canceled') {
      await ensureConidiadManagedTunnel(userDataPath, environment.id)
    }
    return result
  })
}
