/** C7 supplies visible demand; these production probes serve the WSL liveness supervisor. */
import {
  probeThenWatchWslConidiadBridges,
  type WslConidiadBridgeActivity
} from './wsl-conidiad-bridge-activity'
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import {
  type ConidiadTerminalCensus,
  UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import { requestConidiadTerminalCensus } from '../../managed-server/lifecycle/conidiad-terminal-census-client'
import { subscribeSystemPowerLifecycle } from '../../power/system-power-lifecycle'
import {
  deferUntilWslDistroRunning,
  readSettledConfirmedRunningWslDistros
} from '../discovery/wsl-background-distro-gate'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { readWslGuestIdentity } from '../execution/wsl-guest-process-identity'
import type { WslConidiadConnection } from './wsl-conidiad-connection-types'
import type { WslConidiadConnectionManager } from './wsl-conidiad-connection'
import { defaultWslConidiadEnvironmentId } from './wsl-conidiad-deploy'
import { EXIT_SETTLE_MS } from './wsl-conidiad-liveness-evidence'
import { requireConfirmedRunning } from './wsl-conidiad-connection-errors'
import { WslConidiadLivenessSupervisor } from './wsl-conidiad-liveness-supervisor'
import { createWslConidiadHostTransport } from './wsl-conidiad-host-transport'
import { openWslConidiadWatch } from './wsl-conidiad-watch'
import { isWslHostIdleStopped } from '../host-lifecycle/wsl-host-idle-stop'

function transportFor(distro: string, environmentId = defaultWslConidiadEnvironmentId(distro)) {
  return createWslConidiadHostTransport({
    target: { kind: 'wsl', id: environmentId, distro, label: distro }
  })
}

/** Every session counts (activation time 0): liveness asks how many survived, not how new. */
function collectWslConidiadCensus(connection: WslConidiadConnection): Promise<ConidiadTerminalCensus> {
  const offer = parsePairingCode(connection.pairingOffer)
  return offer
    ? requestConidiadTerminalCensus(pairedRuntimeConnectionFromOffer(offer), 0)
    : Promise.resolve(UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS)
}

export function createWslConidiadLivenessSupervisor(options: {
  manager: WslConidiadConnectionManager
  bridgeActivity: WslConidiadBridgeActivity
  holder: WslDistroHolder
  hasUserVisibleWork: (distro: string) => boolean | Promise<boolean>
}): WslConidiadLivenessSupervisor {
  return new WslConidiadLivenessSupervisor({
    manager: options.manager,
    readRunning: ({ distro, exitedAt, probedAfter }) => {
      const settled =
        exitedAt === null || exitedAt === undefined ? undefined : exitedAt + EXIT_SETTLE_MS
      return readSettledConfirmedRunningWslDistros(
        distro,
        probedAfter === undefined ? settled : Math.max(settled ?? -Infinity, probedAfter)
      )
    },
    readIdentity: (distro, conidiadPid) => readWslGuestIdentity(transportFor(distro), conidiadPid),
    openWatch: (connection) =>
      probeThenWatchWslConidiadBridges(
        () =>
          openWslConidiadWatch(
            transportFor(connection.distro, connection.environmentId),
            connection.remotePort
          ),
        options.bridgeActivity,
        connection.environmentId
      ),
    collectCensus: collectWslConidiadCensus,
    hasUserVisibleWork: options.hasUserVisibleWork,
    // Registered hosts use the default id; the idle-stop close lands before the exit's settle ends.
    wasIdleStopped: (distro) => isWslHostIdleStopped(defaultWslConidiadEnvironmentId(distro)),
    deferUntilRunning: deferUntilWslDistroRunning,
    requireRunning: async (distro) =>
      requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro),
    // Liveness is background work: the holder may re-spawn only into a distro that runs (E9).
    ensureHolder: (distro) =>
      options.holder.ensureHeld(distro, {
        requireRunning: async () =>
          requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro)
      }),
    subscribePower: subscribeSystemPowerLifecycle
  })
}
