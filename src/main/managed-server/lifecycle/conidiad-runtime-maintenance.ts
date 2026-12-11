import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  ConidiadManagedDeployResult,
  ConidiadManagedPastLiveTerminals
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'

import { materializeConidiadArtifact } from '../../conidiad/artifact-slots/conidiad-artifact-materializer'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import { wakeAlreadyActiveConidiad } from './conidiad-already-active-wake'
import {
  clearManagedConidiadUpdateDeferral,
  recordManagedConidiadUpdateDeferral
} from './conidiad-managed-update-deferrals'

import {
  isForceableConidiadDeferral,
  managedConidiadSlot,
  probeManagedConidiadReadiness,
  resolveLinkedConidiadContext
} from './conidiad-managed-runtime-context'

import type { requireManagedConidiadEnvironment } from './conidiad-managed-runtime-context'

import type { ConidiadRemoteContext } from '../install/conidiad-remote-context'
import { deployConidiad } from '../install/conidiad-remote-deploy'
import type { ConidiadDeployOptions } from '../install/conidiad-remote-deploy'
import type { ConidiadUpdateForce } from '../activation/conidiad-update-plan'
import { CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/conidiad-installed-activation'
import {
  pruneManagedConidiadVersions,
  pruneSupersededConidiadCandidates
} from './conidiad-managed-version-gc'

import { clearConidiadUpdateFailedThisLaunch } from './conidiad-managed-update-failure-memory'
import {
  admitConfirmedIncumbent,
  admitConidiadRecordForIntent,
  managedConidiadUpdateForce
} from './conidiad-managed-update-decision'
import { collectManagedTerminalCensus } from './conidiad-terminal-census-client'
import { updateTerminalCounts } from '../activation/conidiad-fenced-stop'
import { refreshMaintainedConidiadPairing } from './conidiad-maintenance-pairing-refresh'
import type { LifecycleArgs } from './conidiad-managed-lifecycle'
import { withManagedConidiadLifecycle, followLaunchedServerPort } from './conidiad-managed-lifecycle'

export async function updateManagedConidiadEnvironment(
  userDataPath: string,
  args: LifecycleArgs & {
    force?: boolean
    pastLiveTerminals?: ConidiadManagedPastLiveTerminals
    endInProcessTerminals?: boolean
  }
): Promise<ConidiadManagedDeployResult> {
  const { pastLiveTerminals } = args
  // Update anyway keeps Update's version admission even if a caller also passed force.
  const intent = args.force && !pastLiveTerminals ? 'force' : 'update'
  return await withManagedConidiadLifecycle(userDataPath, args.selector, async (managed) => {
    const admitIntent = admitConidiadRecordForIntent(intent, getAppEnvironment().getVersion())
    // Checked under the host fence: another desktop may have activated a build since the confirm.
    const admitRecord: NonNullable<ConidiadDeployOptions['admitRecord']> = pastLiveTerminals
      ? admitConfirmedIncumbent(admitIntent, pastLiveTerminals.incumbentVersion)
      : admitIntent
    // A confirmed uncounted census needs full force, which still requires proof no daemon is running.
    const force = managedConidiadUpdateForce(args)
    const result = await runManagedConidiadUpdate(
      userDataPath,
      managed,
      await resolveLinkedConidiadContext(managed.environment, managed.deployment, args.signal),
      { signal: args.signal, force, admitRecord }
    )
    // A completed manual update clears automatic failure suppression; deferred attempts do not.
    if (result.outcome !== 'deferred') {
      clearConidiadUpdateFailedThisLaunch({ kind: 'ssh', id: managed.deployment.sshTargetId })
    }
    return result
  })
}

export async function runManagedConidiadUpdate(
  userDataPath: string,
  { environment, deployment }: Awaited<ReturnType<typeof requireManagedConidiadEnvironment>>,
  context: ConidiadRemoteContext,
  args: {
    force?: ConidiadUpdateForce
    signal?: AbortSignal
    localConidiadDir?: string
    admitRecord?: ConidiadDeployOptions['admitRecord']
  }
): Promise<ConidiadManagedDeployResult> {
  const { signal } = args
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this update.
  const hold = await holdWslForSshUpgrade(context, signal)
  try {
    signal?.throwIfAborted()
    const { countFirst, ...recount } = updateTerminalCounts((options) =>
      collectManagedTerminalCensus(
        userDataPath,
        environment,
        context.activationRecord,
        undefined,
        options
      )
    )
    const census = await countFirst()
    const localConidiadDir =
      args.localConidiadDir ?? (await materializeConidiadArtifact(context.serverTarget, { signal }))
    const slot = managedConidiadSlot(context, deployment.remotePort, signal)
    const result = await deployConidiad({
      ...slot,
      localConidiadDir,
      target: context.serverTarget,
      census,
      ...recount,
      censusRecord: context.activationRecord,
      force: args.force,
      appVersion: getAppEnvironment().getVersion(),
      ...(args.admitRecord ? { admitRecord: args.admitRecord } : {})
    })
    if (result.outcome === 'installed-not-activated') {
      const deferral = {
        outcome: 'deferred' as const,
        candidateVersion: result.fullVersion,
        code: result.code,
        reason: result.reason,
        // Force may override policy deferrals, including a newer host build.
        forceable:
          isForceableConidiadDeferral(result) || result.code === CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE
      }
      // Policy refusal is final for this host, not a transient update to retry.
      if (result.code !== CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE) {
        recordManagedConidiadUpdateDeferral(environment.id, deferral, context.activationRecord)
      }
      await pruneSupersededConidiadCandidates(slot, context.serverTarget, result.fullVersion)
      return deferral
    }
    clearManagedConidiadUpdateDeferral(environment.id)
    const alreadyActive = result.outcome === 'already-active'
    const managed = { environmentId: environment.id, hostLabel: context.target.label }
    const started = alreadyActive && (await wakeAlreadyActiveConidiad(slot, managed))
    const readiness = await probeManagedConidiadReadiness(
      context,
      localConidiadDir,
      result.fullVersion,
      signal
    )
    await pruneManagedConidiadVersions({
      slot,
      serverTarget: context.serverTarget,
      activeVersion: result.fullVersion,
      readiness
    })
    const updated = await refreshMaintainedConidiadPairing(userDataPath, environment.id, readiness)
    if (started || result.outcome !== 'already-active') {
      await followLaunchedServerPort(userDataPath, environment.id)
    }
    return {
      outcome: result.outcome === 'already-active' ? 'already-current' : 'updated',
      environment: redactRuntimeEnvironment(updated),
      activeVersion: result.fullVersion
    }
  } finally {
    hold?.release()
  }
}
