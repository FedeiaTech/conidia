import { hostMallocTunablesLaunchEnv } from '../../memory/host-malloc-tunables'
import type { ConidiadHostTransport } from '../../managed-server/install/conidiad-host-transport'

/** An older slot would leak GLIBC_TUNABLES to user shells, so only this build's own slot gets it. */
export function withOwnBuildLaunchEnv<T extends ConidiadHostTransport>(
  conn: T,
  ownBuildVersion: () => string | null
): T {
  const conidiadLaunchEnv: ConidiadHostTransport['conidiadLaunchEnv'] = async (launch) => [
    ...((await conn.conidiadLaunchEnv?.(launch)) ?? []),
    ...(launch.fullVersion === ownBuildVersion() ? hostMallocTunablesLaunchEnv() : [])
  ]
  // Delegate rather than spread so prototype methods survive; #private fields would still need explicit forwarding.
  return Object.create(conn, { conidiadLaunchEnv: { value: conidiadLaunchEnv } })
}
