import {
  cancelManagedConidiadStop,
  forgetManagedConidiadEnvironment,
  forgetRedundantManagedConidiadEnvironment,
  stopManagedConidiadEnvironment
} from '../../../managed-server/lifecycle/conidiad-runtime-decommission'
import { getManagedConidiadRuntimeStatus } from '../../../managed-server/lifecycle/conidiad-runtime-status'
import { recoverManagedConidiadEnvironment } from '../../../managed-server/lifecycle/conidiad-managed-recovery'
import { rollbackManagedConidiadEnvironment } from '../../../managed-server/lifecycle/conidiad-managed-rollback'
import { updateManagedConidiadEnvironment } from '../../../managed-server/lifecycle/conidiad-runtime-maintenance'
import { getConidiadSshDeployment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type {
  ConidiadManagedRestartResult,
  ConidiadManagedStaleLockReclaimRequest,
  ConidiadManagedStaleLockReclaimResult
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { restartManagedConidiadEnvironment } from '../../../managed-server/lifecycle/conidiad-managed-launch-session'
import { forgetManagedConidiadAutomaticFailures } from '../../../managed-server/lifecycle/conidiad-managed-tunnel'
import { runManagedConidiadStaleLockReclaim } from '../../../managed-server/lifecycle/conidiad-managed-stale-lock-reclaim'
import { clearLaunchSessionNote } from './runtime-environment-managed-tunnel'
import { forgetLaunchSessionVerdict } from '../../ssh/ssh-host-launch-session-note'
import {
  liftUserHoldsForServerAction,
  resumeRuntimeEnvironmentStatus
} from '../../ssh/ssh-host-user-disconnect'
import { releaseUnlinkedHostTransport } from '../../ssh/ssh-session-teardown'
import { forgetWslHostEnvironment } from '../../wsl/wsl-host-forget'
import type { ManagedServerActions } from '../../../runtime/hosts/management/managed-server-actions-registry'
import {
  retireRemovedRuntimeEnvironment,
  type RemovedServerStore
} from '../catalog/runtime-environment-removal-cleanup'

export type ManagedConidiadActionOptions = {
  getUserDataPath: () => string
  getActiveEnvironmentId: () => string | null | undefined
  invalidateTransport: (environmentId: string) => Promise<void> | void
  clearHostServerNotes: (sshTargetId: string, environmentId: string) => void
  clearHostServerStatus: (sshTargetId: string) => void
  store: RemovedServerStore
}

export function createManagedConidiadActions(
  options: ManagedConidiadActionOptions
): ManagedServerActions {
  const userDataPath = options.getUserDataPath
  const unlinkPolicy = {
    isActiveEnvironment: (environmentId: string) =>
      options.getActiveEnvironmentId() === environmentId,
    retireLocalState: (environmentId: string) =>
      retireRemovedRuntimeEnvironment(
        environmentId,
        options.invalidateTransport,
        options.store,
        userDataPath()
      ),
    releaseHostTransport: releaseUnlinkedHostTransport
  }
  return {
    status: (selector, options) =>
      getManagedConidiadRuntimeStatus(userDataPath(), selector, undefined, options),
    update: (selector, force, pastLiveTerminals, endInProcessTerminals) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await updateManagedConidiadEnvironment(userDataPath(), {
          selector,
          force,
          ...(pastLiveTerminals ? { pastLiveTerminals } : {}),
          ...(endInProcessTerminals === true ? { endInProcessTerminals } : {})
        })
        if (result.outcome === 'updated') {
          await options.invalidateTransport(result.environment.id)
        }
        if (result.outcome !== 'deferred') {
          const targetId = getConidiadSshDeployment(result.environment)?.sshTargetId
          if (targetId) {
            options.clearHostServerNotes(targetId, result.environment.id)
          }
        }
        return result
      }),
    rollback: (selector) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await rollbackManagedConidiadEnvironment(userDataPath(), { selector })
        if (result.outcome === 'rolled-back') {
          await options.invalidateTransport(result.environment.id)
        }
        return result
      }),
    recover: (selector, acceptChangedState) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await recoverManagedConidiadEnvironment(userDataPath(), {
          selector,
          acceptChangedState: acceptChangedState === true
        })
        if (result.outcome === 'recovered' && result.activeVersion) {
          await options.invalidateTransport(result.environment.id)
        }
        return result
      }),
    stop: async (selector) => {
      const result = await stopManagedConidiadEnvironment(userDataPath(), { selector }, unlinkPolicy)
      if (result.outcome === 'unlinked') {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    },
    cancelStop: async (selector) => await cancelManagedConidiadStop(userDataPath(), { selector }),
    forget: async (selector) => {
      const wslHost = await forgetWslHostEnvironment(userDataPath(), selector, unlinkPolicy)
      if (wslHost) {
        return wslHost
      }
      const result = await forgetManagedConidiadEnvironment(userDataPath(), { selector }, unlinkPolicy)
      if (result.outcome === 'forgotten' && result.sshTargetId) {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    },
    forgetRedundant: async (selector) => {
      const result = await forgetRedundantManagedConidiadEnvironment(
        userDataPath(),
        { selector },
        unlinkPolicy
      )
      if (result.outcome === 'forgotten' && result.sshTargetId) {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    }
  }
}

export async function restartManagedConidiad(
  options: ManagedConidiadActionOptions,
  selector: string
): Promise<ConidiadManagedRestartResult> {
  return asExplicitServerAction(options.getUserDataPath(), selector, async () => {
    const result = await restartManagedConidiadEnvironment(options.getUserDataPath(), selector)
    if (result.outcome === 'restarted') {
      await reconnectRestartedManagedConidiad(options, result.environmentId)
    }
    return result
  })
}

export async function reclaimManagedConidiadStaleLock(
  options: ManagedConidiadActionOptions,
  selector: string,
  request: ConidiadManagedStaleLockReclaimRequest
): Promise<ConidiadManagedStaleLockReclaimResult> {
  const result = await runManagedConidiadStaleLockReclaim(options.getUserDataPath(), selector, request)
  // Reconnect also replaces stale-lock feedback when no process had started.
  if (result.status === 'reclaimed') {
    await reconnectRestartedManagedConidiad(options, result.environmentId)
  }
  return result
}

async function reconnectRestartedManagedConidiad(
  options: ManagedConidiadActionOptions,
  environmentId: string
): Promise<void> {
  await options.invalidateTransport(environmentId)
  const environment = await resolveEnvironment(options.getUserDataPath(), environmentId)
  const targetId = getConidiadSshDeployment(environment)?.sshTargetId
  if (targetId) {
    options.clearHostServerNotes(targetId, environmentId)
    forgetLaunchSessionVerdict(targetId)
    clearLaunchSessionNote(targetId, environmentId)
  }
}

/** A user's Update, Rollback, Recover or Restart is a Connect: it re-arms automatic starts and lifts a Disconnect. */
async function asExplicitServerAction<T>(
  userDataPath: string,
  selector: string,
  action: () => Promise<T>
): Promise<T> {
  let lifted: string[] = []
  try {
    const environment = await resolveEnvironment(userDataPath, selector)
    forgetManagedConidiadAutomaticFailures(userDataPath, environment.id)
    lifted = await liftUserHoldsForServerAction(environment)
  } catch {
    // An unknown selector fails in the action itself with its own error.
  }
  try {
    // `action` includes its transport invalidation, so resumed status never probes the old transport.
    return await action()
  } finally {
    await resumeLiftedStatus(lifted)
  }
}

async function resumeLiftedStatus(environmentIds: readonly string[]): Promise<void> {
  try {
    await resumeRuntimeEnvironmentStatus(environmentIds)
  } catch (error) {
    // A server removed during the action has no status to resume; keep the action's own result.
    console.warn('[managed-conidiad] Could not resume status after an explicit action:', error)
  }
}
