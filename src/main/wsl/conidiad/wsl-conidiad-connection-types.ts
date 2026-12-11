import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { ConidiadTunnelIdentity } from '../../managed-server/lifecycle/conidiad-managed-tunnel-identity'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { ConidiadHostTransport } from '../../managed-server/install/conidiad-host-transport'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import type { WslConidiadConnectionStatus } from './wsl-conidiad-connection-status'
import type { WslConidiadDeployOptions, WslConidiadLaunch } from './wsl-conidiad-launch-contract'
import type { WslConidiadHostTarget } from './wsl-conidiad-host-target'
import type { WslConidiadPairingRecovery } from './wsl-conidiad-pairing-identity'
import type { WslConidiadStdioBridgeOptions } from './wsl-conidiad-stdio-bridge'

/** One open bridge to a distro's conidiad, as the connection manager publishes it. */
export type WslConidiadConnection = {
  distro: string
  environmentId: string
  /** The loopback port on this machine the pairing offer points at. */
  localPort: number
  /** conidiad's port inside the distro. */
  remotePort: number
  fullVersion: string
  /** conidiad's pid inside the distro, from its pid file; null when unreadable. */
  pid: number | null
  /** The Linux account conidiad runs as; null when the launch couldn't read it. */
  linuxUser: string | null
  /** The distro's default account when it differs from `linuxUser`. */
  defaultLinuxUser: string | null
  /** conidiad's pairing code, with its endpoint rewritten to `ws://127.0.0.1:<localPort>`. */
  pairingOffer: string
  /** An app update the incumbent `fullVersion` is waiting to take (live terminals). */
  deferredUpdate: WslHostDeferredUpdate | null
  close(): Promise<void>
}

export type WslConidiadConnectionDependencies = {
  holder?: WslDistroHolder
  getPairingOffer?: (environmentId: string) => PairingOffer | null | Promise<PairingOffer | null>
  /** The bridge port the host's record saved: rebinding it keeps the pairing across app restarts. */
  recordedLocalPort?: (environmentId: string) => number | null | Promise<number | null>
  deployAndLaunch?: (distro: string, options: WslConidiadDeployOptions) => Promise<WslConidiadLaunch>
  createTransport?: (target: WslConidiadHostTarget) => ConidiadHostTransport
  listen?: (
    transport: ConidiadHostTransport,
    options: WslConidiadStdioBridgeOptions
  ) => Promise<StartedPortForward>
  verifyIdentity?: (pairingOffer: string, readiness: ServeReadiness) => Promise<ConidiadTunnelIdentity>
  /** Re-pairs a refused enrolled token; without it a refusal fails the connect. */
  pairingRecovery?: Omit<WslConidiadPairingRecovery, 'environmentId'>
  /** A connection (re)opened, its offer changed, or its status moved; null once it closed. */
  onChange?: (
    distro: string,
    connection: WslConidiadConnection | null,
    status: WslConidiadConnectionStatus
  ) => void
}
