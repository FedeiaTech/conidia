// Lost channels drop their sockets but keep the listener; tunnel reconnect logic owns recovery.
import { ConidiadStdioBridgeUnavailableError } from '../../conidiad/diagnostics/conidiad-host-unavailable'
import type { ConidiadHostTransport } from '../install/conidiad-host-transport'
import {
  checkConidiadStdioBridge,
  openConidiadStdioBridgeChannel,
  resolveConidiadStdioBridge,
  type ConidiadStdioBridge
} from './conidiad-stdio-bridge'
import { listenConidiadStdioBridge } from './conidiad-stdio-bridge-listener'

import type { RemoteCommandChannel } from '../install/remote-install-transport'
import type { SshConnection } from '../../ssh/connection/ssh-connection'
import type {
  PortForwardStartOptions,
  SshPortForwardProvider,
  StartedPortForward
} from '../../ssh/port-forwarding/ssh-port-forward-provider'

export type ConidiadStdioBridgeDependencies = {
  resolveBridge: (conn: ConidiadHostTransport, port: number) => Promise<ConidiadStdioBridge>
  checkBridge: (conn: ConidiadHostTransport, bridge: ConidiadStdioBridge) => Promise<unknown>
  openChannel: (conn: ConidiadHostTransport, bridge: ConidiadStdioBridge) => Promise<RemoteCommandChannel>
}

export const CONIDIAD_STDIO_BRIDGE_DEPENDENCIES: ConidiadStdioBridgeDependencies = {
  resolveBridge: resolveConidiadStdioBridge,
  checkBridge: checkConidiadStdioBridge,
  openChannel: openConidiadStdioBridgeChannel
}

export class ConidiadStdioBridgePortForwardProvider implements SshPortForwardProvider {
  constructor(
    private readonly dependencies: ConidiadStdioBridgeDependencies = CONIDIAD_STDIO_BRIDGE_DEPENDENCIES
  ) {}

  canHandle(conn: SshConnection): boolean {
    return conn.getClient() !== null || conn.usesSystemSshTransport()
  }

  start(conn: SshConnection, options: PortForwardStartOptions): Promise<StartedPortForward> {
    return startConidiadStdioBridge(conn, options, this.dependencies)
  }
}

export async function startConidiadStdioBridge(
  host: ConidiadHostTransport,
  options: PortForwardStartOptions,
  deps: ConidiadStdioBridgeDependencies,
  maxChannels?: number
): Promise<StartedPortForward> {
  let bridge: Promise<ConidiadStdioBridge> | null = null
  // Retry failed bridge resolution on the next socket.
  const resolveBridge = (): Promise<ConidiadStdioBridge> => {
    bridge ??= deps.resolveBridge(host, options.remotePort).catch((error: unknown) => {
      bridge = null
      throw error
    })
    return bridge
  }
  try {
    await deps.checkBridge(host, await resolveBridge())
  } catch (error) {
    if (error instanceof ConidiadStdioBridgeUnavailableError) {
      throw error
    }
    // Lost contact does not prove bridge absence; let new sockets resolve it again.
    console.warn('[ssh] Conidia stdio bridge check was unverifiable:', error)
  }
  return listenConidiadStdioBridge(
    options,
    async () => {
      const resolved = await resolveBridge()
      return { channel: await deps.openChannel(host, resolved), mode: resolved.mode }
    },
    maxChannels
  )
}
