import type { ServeReadiness } from '../../server/serve-readiness'
import type { ConidiaRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import { buildServePairingReadiness } from '../../server/serve-pairing-readiness'
import type { ConidiadHealth } from '../diagnostics/conidiad-health'
import type { ConidiadOptions } from './conidiad-start-contract'

export async function buildConidiadServeReadiness(input: {
  options: ConidiadOptions
  runtimeId: string
  rpc: Pick<ConidiaRuntimeRpcServer, 'getWebSocketEndpoint' | 'createPairingOffer'>
  collectHealth: () => Promise<ConidiadHealth>
}): Promise<ServeReadiness> {
  return {
    runtimeId: input.runtimeId,
    ...(await buildServePairingReadiness(input.options, input.rpc)),
    // WSL CLI reconciliation runs only in desktop launch, so no repair is pending here.
    managedWslCliReconciliation: 'settled',
    // Deployers inspect readiness health to reject hosts whose terminal daemon is unavailable.
    health: await input.collectHealth()
  }
}
