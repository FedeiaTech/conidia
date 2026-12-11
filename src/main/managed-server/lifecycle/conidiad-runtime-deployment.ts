// Target claims preserve environment identity so interrupted deploys resume the same registration.
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { randomUUID } from 'node:crypto'
import { assertRuntimeEnvironmentNotReconciling } from '../../../shared/remote-runtime/host-catalog/runtime-environment-reconciliation-record'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { addManagedConidiadEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-conidiad-store'
import {
  getConidiadSshDeployment,
  redactRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  CONIDIAD_MANAGED_REMOTE_PORT,
  type ConidiadManagedDeferral,
  type ConidiadManagedDeployResult
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { getManagedConidiadFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-conidiad-ssh-owner'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import { materializeConidiadArtifact } from '../../conidiad/artifact-slots/conidiad-artifact-materializer'
import {
  closeConidiadManagedTunnel,
  ensureConidiadManagedTunnel,
  startConidiadManagedTunnel
} from './conidiad-managed-tunnel'
import { recoverInterruptedConidiadActivation } from '../activation/conidiad-activation-recovery'
import { wakeAlreadyActiveConidiad } from './conidiad-already-active-wake'
import { readConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import {
  resolveConidiadRemoteContext,
  type ConidiadRemoteContext
} from '../install/conidiad-remote-context'
import { deployConidiad } from '../install/conidiad-remote-deploy'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import {
  adoptRunningConidiadVersion,
  type ConidiadRunningAdoption
} from '../activation/conidiad-running-version-adoption'
import { readLocalFullVersion } from '../install/remote-versioned-install'

import { CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/conidiad-installed-activation'
import { pruneManagedConidiadVersions } from './conidiad-managed-version-gc'
import { tunneledConidiadPairingCode } from './conidiad-tunneled-pairing'
import { resolveConidiadMigrationFence } from '../../ssh/migration-source/conidiad-migration-source-fence'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { findCollidingEnvironmentName } from '../../../shared/remote-runtime/host-catalog/runtime-environment-name-collision'
import { deployedConidiadTunnelChecks } from './conidiad-managed-tunnel-identity'
import {
  isForceableConidiadDeferral,
  managedConidiadDeployPolicy,
  managedConidiadSlot,
  probeManagedConidiadReadiness,
  requireManagedConidiadInfrastructure
} from './conidiad-managed-runtime-context'

export async function createManagedConidiadEnvironment(
  userDataPath: string,
  args: {
    name: string
    sshTargetId: string
    force?: boolean
    signal?: AbortSignal
    migration?: boolean
  }
): Promise<ConidiadManagedDeployResult> {
  return runTargetLifecycle(args.sshTargetId, async () => {
    const { connectionManager, targetStore, claims } = requireManagedConidiadInfrastructure()
    const environmentId =
      getManagedConidiadFenceEnvironmentId(targetStore.getTarget(args.sshTargetId)) ?? randomUUID()
    // Duplicate/name checks before an add: a crash-zeroed list must read as empty here.
    const environments = await listEnvironments(userDataPath, { recoverBlankStore: true })
    const registered = environments.find((entry) => entry.id === environmentId)
    if (registered) {
      assertRuntimeEnvironmentNotReconciling(registered)
      if (getConidiadSshDeployment(registered)?.sshTargetId !== args.sshTargetId) {
        throw new Error('The SSH target is owned by a server that is not deployed on it.')
      }
    }
    const namesake = findCollidingEnvironmentName(
      environments.filter((entry) => entry.id !== environmentId),
      args.name
    )
    if (namesake) {
      throw new Error(`A server named "${namesake.name}" already exists.`)
    }
    const current = targetStore.getTarget(args.sshTargetId)
    if (args.migration) {
      assertMigrationFence(userDataPath, current, environmentId, args.name)
    }
    const claimed = claims.claim(args.sshTargetId, environmentId, {
      ...(args.migration ? {} : { deployName: args.name }),
      ownerRecorded:
        Boolean(args.migration) || Boolean(current?.conidiadProvisioning) || Boolean(registered)
    })
    await claims.flush(args.signal)
    const targetGeneration = claimed.generation
    if (targetGeneration === undefined) {
      throw new Error(
        'The SSH registration for this host’s Conidia server has no durable generation.'
      )
    }
    if (
      registered &&
      getConidiadSshDeployment(registered)?.sshTargetGeneration !== targetGeneration
    ) {
      throw new Error('The saved Conidia server for this host has a stale SSH target generation.')
    }
    let environmentRegistered = false
    try {
      const connection = await connectionManager.connect(claimed)
      let context = await resolveConidiadRemoteContext(claimed, connection, args.signal)
      const slot = managedConidiadSlot(context, CONIDIAD_MANAGED_REMOTE_PORT, args.signal)
      const recovery = await recoverInterruptedConidiadActivation(slot)
      if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
        throw new Error(recovery.reason)
      }
      if (recovery.outcome === 'recovered') {
        context = { ...context, activationRecord: await readConidiadActivationRecord(slot) }
      }
      if (registered) {
        environmentRegistered = true
        const current = await ensureConidiadManagedTunnel(userDataPath, registered.id)
        const activeVersion = context.activationRecord.active
        if (!activeVersion) {
          throw new Error('This host’s Conidia server has no active runtime version.')
        }
        return {
          outcome: 'already-current',
          environment: redactRuntimeEnvironment(current),
          activeVersion
        }
      }
      const localConidiadDir = await materializeConidiadArtifact(context.serverTarget, {
        signal: args.signal
      })
      // Adopt before upload: only the paired incumbent can count terminals; redeploy would defer.
      const localVersion = readLocalFullVersion(localConidiadDir)
      const adopted = args.force
        ? null
        : await adoptRunningConidiadVersion(slot, context.activationRecord, localVersion)
      const { active } = context.activationRecord
      if (!adopted && !args.force && active && active !== localVersion) {
        // Wake may observe a peer's changed record; census admission must use that same record.
        context = { ...context, activationRecord: await readConidiadActivationRecord(slot) }
      }
      const serving: DeployedConidiad | ConidiadManagedDeferral =
        adopted ??
        (await deployOwnConidiad(context, { ...slot, conn: connection }, localConidiadDir, args))
      if ('outcome' in serving) {
        return serving
      }
      // Read the bound port: the preferred port may belong to another host process.
      const tunnel = deployedConidiadTunnelChecks(serving.readiness, serving.reprobe)
      const localPort = await startConidiadManagedTunnel(
        environmentId,
        claimed,
        connection,
        tunnel.remotePort,
        { ...tunnel, preferredPort: CONIDIAD_MANAGED_REMOTE_PORT }
      )
      const environment = await addManagedConidiadEnvironment(userDataPath, {
        id: environmentId,
        name: args.name,
        pairingCode: tunneledConidiadPairingCode(tunnel.readiness(), localPort),
        conidiadDeployment: {
          sshTargetId: claimed.id,
          sshTargetGeneration: targetGeneration,
          localPort,
          remotePort: CONIDIAD_MANAGED_REMOTE_PORT
        }
      })
      environmentRegistered = true
      return {
        outcome: serving.created ? 'created' : 'already-current',
        environment: redactRuntimeEnvironment(environment),
        activeVersion: serving.version
      }
    } finally {
      if (!environmentRegistered) {
        await closeConidiadManagedTunnel(environmentId).catch(() => undefined)
      }
    }
  })
}

type DeployedConidiad = ConidiadRunningAdoption & { created?: true }

async function deployOwnConidiad(
  context: ConidiadRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedConidiadSlot>,
  localConidiadDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedConidiad | ConidiadManagedDeferral> {
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this deploy.
  const hold = await holdWslForSshUpgrade(context, args.signal)
  try {
    return await deployHeldConidiad(context, slot, localConidiadDir, args)
  } finally {
    hold?.release()
  }
}

async function deployHeldConidiad(
  context: ConidiadRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedConidiadSlot>,
  localConidiadDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedConidiad | ConidiadManagedDeferral> {
  const appVersion = getAppEnvironment().getVersion()
  const deployResult = await deployConidiad({
    ...slot,
    localConidiadDir,
    target: context.serverTarget,
    ...managedConidiadDeployPolicy(context, appVersion, args.force ? 'force' : 'connect'),
    force: args.force,
    appVersion
  })
  if (deployResult.outcome === 'installed-not-activated') {
    return {
      outcome: 'deferred',
      candidateVersion: deployResult.fullVersion,
      code: deployResult.code,
      reason: deployResult.reason,
      forceable:
        isForceableConidiadDeferral(deployResult) ||
        deployResult.code === CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE
    }
  }
  if (deployResult.outcome === 'already-active') {
    await wakeAlreadyActiveConidiad(slot)
  }
  const reprobe = () =>
    probeManagedConidiadReadiness(context, localConidiadDir, deployResult.fullVersion, args.signal)
  const readiness = await reprobe()
  await pruneManagedConidiadVersions({
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployResult.fullVersion,
    readiness
  })
  return {
    version: deployResult.fullVersion,
    readiness,
    reprobe,
    ...(deployResult.outcome === 'already-active' ? {} : { created: true as const })
  }
}

function assertMigrationFence(
  userDataPath: string,
  target: SshTarget | undefined,
  environmentId: string,
  name: string
): void {
  const fence = target ? resolveConidiadMigrationFence(userDataPath, target) : null
  if (
    fence?.state !== 'fenced' ||
    fence.cutover.destinationEnvironmentId !== environmentId ||
    fence.cutover.destinationName !== name
  ) {
    throw new Error('conidiad_migration_fence_required')
  }
}
