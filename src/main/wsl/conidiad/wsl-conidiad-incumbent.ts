/** E1: open a temporary bridge for incumbent census before activation. Unproven state is unverifiable, never zero; WSL has no standing deploy tunnel. */
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { CONIDIAD_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import {
  type ConidiadTerminalCensus,
  UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import type { ServeReadiness } from '../../server/serve-readiness'
import { probeActiveConidiadReadiness } from '../../managed-server/activation/conidiad-active-readiness'
import { conidiadBoundPort } from '../../managed-server/lifecycle/conidiad-managed-bound-port'
import { managedConidiadInstallDir } from '../../managed-server/lifecycle/conidiad-managed-runtime-context'
import { wakeStoppedManagedConidiad } from '../../managed-server/lifecycle/conidiad-managed-wake'
import type { ConidiadRemoteContext } from '../../managed-server/install/conidiad-remote-context'
import type { ConidiadSlotOptions } from '../../managed-server/activation/conidiad-recovery-slot'
import { readRemoteConidiadBuildHash } from '../../managed-server/install/conidiad-remote-build-hash'
import {
  requestConidiadTerminalCensus,
  type ConidiadTerminalCensusRequestOptions
} from '../../managed-server/lifecycle/conidiad-terminal-census-client'
import { updateTerminalCounts } from '../../managed-server/activation/conidiad-fenced-stop'
import { tunneledConidiadPairingCode } from '../../managed-server/lifecycle/conidiad-tunneled-pairing'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import type { ConidiadHostTransport } from '../../managed-server/install/conidiad-host-transport'
import type { WslConidiadHostTarget } from './wsl-conidiad-host-target'
import { listenWslConidiadStdioBridge } from './wsl-conidiad-stdio-bridge'

export type WslConidiadIncumbent = {
  census: ConidiadTerminalCensus
  /** The incumbent's proven readiness; null when it could not be started or proven. */
  readiness: ServeReadiness | null
  /** Recount without wake and close terminal admission before activation stops the incumbent; unreadable never means zero. */
  recount: (admissionFenceId?: string) => Promise<ConidiadTerminalCensus>
  /** Reopens the admission `recount` closed, when the incumbent keeps running. */
  releaseAdmission: (admissionFenceId?: string) => Promise<void>
}

type IncumbentArgs = {
  context: ConidiadRemoteContext<WslConidiadHostTarget>
  slot: ConidiadSlotOptions
  /** This desktop's enrolled pairing; null before its first pairing. */
  paired?: PairingOffer | null
}

const UNREADABLE: WslConidiadIncumbent = {
  census: UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS,
  readiness: null,
  recount: async () => UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS,
  releaseAdmission: async () => {}
}

/** An incumbent never woken has no daemon to ask; say which check stopped it, not that the daemon was silent. */
function unreadableBecause(because: string): WslConidiadIncumbent {
  const census = {
    ...UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS,
    unansweredBecause: because
  }
  return { ...UNREADABLE, census, recount: async () => census }
}

function wakeBlockedReason(
  wake: Awaited<ReturnType<typeof wakeStoppedManagedConidiad>>,
  version: string
): string | null {
  if (wake.outcome === 'unverifiable') {
    return (
      `Conidia could not tell whether conidiad ${version} is still running on the host: its PID ` +
      'check was inconclusive, or another process still runs that build.'
    )
  }
  if (wake.outcome === 'fenced') {
    return 'Another launch or update holds the activation lock on the host.'
  }
  return wake.outcome === 'recovery-refused' ? wake.reason : null
}

export type WslConidiadIncumbentDependencies = {
  wake: typeof wakeStoppedManagedConidiad
  probe: typeof probeActiveConidiadReadiness
  readBuildHash: typeof readRemoteConidiadBuildHash
  listen: (
    transport: ConidiadHostTransport,
    remotePort: number,
    target: WslConidiadHostTarget
  ) => Promise<StartedPortForward>
  census: typeof requestConidiadTerminalCensus
}

const DEFAULT_DEPENDENCIES: WslConidiadIncumbentDependencies = {
  wake: wakeStoppedManagedConidiad,
  probe: probeActiveConidiadReadiness,
  readBuildHash: readRemoteConidiadBuildHash,
  listen: (transport, remotePort, target) =>
    listenWslConidiadStdioBridge(transport, {
      environmentId: target.id,
      distro: target.distro,
      remotePort,
      localPort: 0,
      label: `Conidia server in WSL: ${target.label} (update check)`
    }),
  census: requestConidiadTerminalCensus
}

/** Wake reboot/idle-stopped incumbent, census its daemon, then close the temporary bridge before returning. */
export async function readWslConidiadIncumbent(
  args: IncumbentArgs,
  dependencies: WslConidiadIncumbentDependencies = DEFAULT_DEPENDENCIES
): Promise<WslConidiadIncumbent> {
  const record = args.context.activationRecord
  const activatedAt = record.activatedAt ? Date.parse(record.activatedAt) : Number.NaN
  if (!record.active || !Number.isFinite(activatedAt) || activatedAt < 0) {
    return UNREADABLE
  }
  let readiness: ServeReadiness
  try {
    const wake = await dependencies.wake(args.slot)
    if (wake.outcome === 'started') {
      readiness = wake.readiness
    } else if (wake.outcome === 'serving') {
      const remoteInstallDir = managedConidiadInstallDir(args.context, record.active)
      readiness = await dependencies.probe(
        { ...args.slot, remoteInstallDir },
        {
          buildHash: await dependencies.readBuildHash(args.slot, remoteInstallDir),
          fullVersion: record.active
        }
      )
    } else {
      const because = wakeBlockedReason(wake, record.active)
      return because ? unreadableBecause(because) : UNREADABLE
    }
  } catch {
    return UNREADABLE
  }
  const counts = updateTerminalCounts((options) =>
    countIncumbentTerminals(args, readiness, activatedAt, dependencies, options)
  )
  return {
    census: await counts.countFirst(),
    readiness,
    recount: counts.recountCensus,
    releaseAdmission: counts.releaseIncumbentAdmission
  }
}

async function countIncumbentTerminals(
  args: IncumbentArgs,
  readiness: ServeReadiness,
  activatedAt: number,
  dependencies: WslConidiadIncumbentDependencies,
  options: ConidiadTerminalCensusRequestOptions
): Promise<ConidiadTerminalCensus> {
  let forward: StartedPortForward | null = null
  try {
    forward = await dependencies.listen(
      args.slot.conn,
      conidiadBoundPort(readiness) ?? CONIDIAD_MANAGED_REMOTE_PORT,
      args.context.target
    )
    // Use enrolled grants; startup offers would enroll a fresh device on every census.
    const offer = parsePairingCode(
      tunneledConidiadPairingCode(readiness, forward.entry.localPort, args.paired)
    )
    if (!offer) {
      return UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
    }
    return await dependencies.census(
      pairedRuntimeConnectionFromOffer(offer),
      activatedAt,
      undefined,
      options
    )
  } catch {
    return UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
  } finally {
    await forward?.close().catch(() => {})
  }
}
