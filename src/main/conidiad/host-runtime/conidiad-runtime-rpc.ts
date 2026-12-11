import { ConidiaRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import type { ConidiadOptions } from '../serve-startup/conidiad-start-contract'
import { conidiadCandidateUncommitted } from '../host-lifecycle/conidiad-supervisor-channel'
import { resolveConidiadWebClientRoot } from '../serve-startup/conidiad-command-arguments'
import {
  clearDesktopRuntimeFallbackPort,
  conidiadWsPortOptions
} from '../serve-startup/conidiad-ws-port-policy'

export function createConidiadRuntimeRpcServer(
  runtime: ConidiaRuntimeService,
  userDataPath: string,
  options: ConidiadOptions,
  bindHost: string,
  onRemoteRuntimeClientReady?: () => void
): ConidiaRuntimeRpcServer {
  clearDesktopRuntimeFallbackPort(userDataPath)
  return new ConidiaRuntimeRpcServer({
    runtime,
    userDataPath,
    enableWebSocket: true,
    fenceUntilCommitted: conidiadCandidateUncommitted(),
    // Pin operator exposure across restarts; pairing must not silently widen a loopback bind.
    pinnedBindHost: bindHost,
    onRemoteRuntimeClientReady: onRemoteRuntimeClientReady && {
      notify: onRemoteRuntimeClientReady,
      includeForwardedPairings: Boolean(options.pairingAddress)
    },
    serveNetworkSources: {
      allowPublic: options.allowPublic === true,
      refusePublic: options.refusePublic === true,
      pairingAddress: options.pairingAddress ?? null
    },
    webClientRoot: resolveConidiadWebClientRoot(options.webClientRoot),
    ...conidiadWsPortOptions(options.port)
  })
}
