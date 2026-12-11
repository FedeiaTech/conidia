/** Use the managed SSH repair gate for refused WSL enrollment: serialize, cap attempts and require the pinned host key. Read new offers inside the local distro. */
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  findWslHostDeployment,
  refreshWslHostPairing
} from '../../../shared/remote-runtime/host-store/runtime-environment-wsl-host-store'
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { readActiveManagedConidiadReadiness } from '../../managed-server/lifecycle/conidiad-managed-bound-port'
import {
  ManagedConidiadPairingRepairs,
  type ManagedConidiadPairingRepairDeps
} from '../../managed-server/lifecycle/conidiad-managed-pairing-repair'

import { ConidiadManagedPairingRepairFailedError } from '../../managed-server/lifecycle/conidiad-managed-pairing-repair-failure'
import { notifyManagedConidiadPairingRepaired } from '../../managed-server/lifecycle/conidiad-managed-pairing-repaired-listener'
import type { WslConidiadHostTarget } from './wsl-conidiad-host-target'
import { type WslConidiadHostTransport, createWslConidiadHostTransport } from './wsl-conidiad-host-transport'
import type { WslConidiadPairingRecovery } from './wsl-conidiad-pairing-identity'

type WslConidiadHostAccess = { target: WslConidiadHostTarget; connection: WslConidiadHostTransport }

export function liveWslConidiadPairingRepairDeps(
  userDataPath: string
): ManagedConidiadPairingRepairDeps<WslConidiadHostAccess> {
  const record = async (environmentId: string) => {
    const found = await findWslHostDeployment(userDataPath, environmentId)
    if (!found) {
      throw new ConidiadManagedPairingRepairFailedError('this server is not a WSL host')
    }
    return found
  }
  return {
    resolve: async (environmentId) => await resolveEnvironment(userDataPath, environmentId),
    connect: async (environment: KnownRuntimeEnvironment) => {
      const target: WslConidiadHostTarget = {
        kind: 'wsl',
        id: environment.id,
        distro: (await record(environment.id)).distro,
        label: environment.name
      }
      return { target, connection: createWslConidiadHostTransport({ target }) }
    },
    readReadiness: async (access) => {
      try {
        return await readActiveManagedConidiadReadiness(access)
      } finally {
        access.connection.dispose()
      }
    },
    ports: async (environment) => {
      const found = await findWslHostDeployment(userDataPath, environment.id)
      return found ? { localPort: found.localPort, remotePort: found.remotePort } : null
    },
    refresh: async (environmentId, pairingCode) => {
      const { localPort, remotePort } = await record(environmentId)
      return (
        await refreshWslHostPairing(userDataPath, environmentId, {
          pairingCode,
          localPort,
          remotePort
        })
      ).environment
    },
    repaired: notifyManagedConidiadPairingRepaired,
    now: Date.now
  }
}

/** One gate per desktop, so the cap and a standing failure hold across every WSL connect. */
export function createWslConidiadPairingRecovery(
  userDataPath: string,
  deps: ManagedConidiadPairingRepairDeps<WslConidiadHostAccess> = liveWslConidiadPairingRepairDeps(
    userDataPath
  )
): Omit<WslConidiadPairingRecovery, 'environmentId'> {
  return { repairs: new ManagedConidiadPairingRepairs(deps), resolve: deps.resolve }
}
