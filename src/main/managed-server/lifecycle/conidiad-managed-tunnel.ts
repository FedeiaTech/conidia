import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { SshConnection } from '../../ssh/connection/ssh-connection'
import { probeManagedConidiadTunnel } from './conidiad-managed-tunnel-resume'
import {
  ensureManagedConidiadServing,
  forgetManagedConidiadServingVerdict
} from './conidiad-managed-serving'
import { getManagedConidiadCrashLoopBrake } from './conidiad-managed-crash-loop'
import { ConidiadManagedTunnelManager } from './conidiad-managed-tunnel-manager'
import { buildOnBindableLocalPort } from './conidiad-managed-tunnel-local-port'
import { getRemoteRuntimeSharedControlAnsweredAt } from '../../ipc/runtime-environments/connections/runtime-environment-shared-control-answers'
import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../ssh/targets/ssh-target-registry'
import {
  MANAGED_CONIDIAD_TUNNEL_TARGETING,
  type ConidiadTunnelStartChecks
} from './conidiad-managed-tunnel-target'
import {
  liveManagedConidiadPairingRepairDeps,
  ManagedConidiadPairingRepairs,
  pairingRevisionOf
} from './conidiad-managed-pairing-repair'
import {
  buildWithPairingRepair,
  type ManagedConidiadPairingRecovery
} from './conidiad-managed-tunnel-pairing-recovery'

const managedTunnels = new ConidiadManagedTunnelManager({
  getConnectionManager: getSshConnectionManager,
  getTargetStore: getSshTargetRegistryStore,
  targeting: MANAGED_CONIDIAD_TUNNEL_TARGETING,
  ensureServing: (input) =>
    ensureManagedConidiadServing({
      ...input,
      probe: probeManagedConidiadTunnel,
      answeredAt: getRemoteRuntimeSharedControlAnsweredAt
    })
})

const pairingRepairs = new Map<string, ManagedConidiadPairingRepairs>()

function pairingRecovery(userDataPath: string): ManagedConidiadPairingRecovery {
  let repairs = pairingRepairs.get(userDataPath)
  if (!repairs) {
    repairs = new ManagedConidiadPairingRepairs(liveManagedConidiadPairingRepairDeps(userDataPath))
    pairingRepairs.set(userDataPath, repairs)
  }
  return {
    resolve: async (environmentId) => await resolveEnvironment(userDataPath, environmentId),
    repairs,
    ensure: (environment) =>
      managedTunnels.ensure(
        environment,
        async () => await resolveEnvironmentOrNull(userDataPath, environment.id)
      )
  }
}

/** Return stored credentials: tunnel repair may have replaced the pairing. */
export async function ensureConidiadManagedTunnel(
  userDataPath: string,
  selector: string
): Promise<KnownRuntimeEnvironment> {
  const { id } = await resolveEnvironment(userDataPath, selector)
  await buildOnBindableLocalPort(userDataPath, id, () =>
    buildWithPairingRepair(pairingRecovery(userDataPath), id, (environment) =>
      managedTunnels.ensure(
        environment,
        async () => await resolveEnvironmentOrNull(userDataPath, id)
      )
    )
  )
  return await resolveEnvironment(userDataPath, id)
}

export async function rebuildConidiadManagedTunnel(
  userDataPath: string,
  selector: string
): Promise<'built' | 'repaired'> {
  const { id } = await resolveEnvironment(userDataPath, selector)
  return buildOnBindableLocalPort(userDataPath, id, () =>
    buildWithPairingRepair(pairingRecovery(userDataPath), id, (environment) =>
      managedTunnels.rebuild(
        environment,
        async () => await resolveEnvironmentOrNull(userDataPath, id)
      )
    )
  )
}

/** Reprove pinned-server refusal before repair; foreign servers must fail identity validation. */
export function recoverRefusedManagedConidiadPairing(
  userDataPath: string,
  environmentId: string
): Promise<'built' | 'repaired'> {
  return rebuildConidiadManagedTunnel(userDataPath, environmentId)
}

/** Ignore failures belonging to older pairing revisions. */
export async function managedConidiadPairingFailureStands(
  userDataPath: string,
  environmentId: string
): Promise<boolean> {
  const environment = await resolveEnvironmentOrNull(userDataPath, environmentId)
  return (
    environment !== null &&
    (pairingRepairs
      .get(userDataPath)
      ?.standingFailure(environmentId, pairingRevisionOf(environment)) ?? null) !== null
  )
}

/** Explicit connect clears recent repair failures and re-arms automatic starts. */
export function forgetManagedConidiadAutomaticFailures(
  userDataPath: string,
  environmentId: string
): void {
  pairingRepairs.get(userDataPath)?.forgetFailures(environmentId)
  getManagedConidiadCrashLoopBrake().forget(environmentId)
  forgetManagedConidiadServingVerdict(environmentId)
}

async function resolveEnvironmentOrNull(userDataPath: string, id: string) {
  try {
    return await resolveEnvironment(userDataPath, id)
  } catch {
    return null
  }
}

export function verifyManagedTunnelServing(environment: KnownRuntimeEnvironment) {
  return managedTunnels.verifyServing(environment)
}

export function disposeConidiadManagedTunnels(): void {
  managedTunnels.dispose()
}

// System SSH forwards have independent processes and can outlive Conidia.
export function shutdownConidiadManagedTunnels(): Promise<void> {
  return managedTunnels.shutdown()
}

export function recoverConidiadManagedTunnelsAfterHostResume(
  userDataPath: string,
  options: { attempts: number; timeoutMs: number }
): Promise<void> {
  return managedTunnels.recoverAfterHostResume({
    ...options,
    resolveEnvironment: async (environmentId) =>
      await resolveEnvironmentOrNull(userDataPath, environmentId)
  })
}

export function startConidiadManagedTunnel(
  environmentId: string,
  target: SshTarget,
  connection: SshConnection,
  remotePort: number,
  checks?: ConidiadTunnelStartChecks
): Promise<number> {
  return managedTunnels.start(environmentId, target, connection, remotePort, checks)
}

export function closeConidiadManagedTunnel(environmentId: string): Promise<void> {
  return managedTunnels.close(environmentId)
}

export function closeConidiadManagedTunnelsForTarget(targetId: string): Promise<void> {
  return managedTunnels.closeTarget(targetId)
}
