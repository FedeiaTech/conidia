import { NODE_RUNTIME_PIN } from '../../node-runtime/node-runtime-pin'
import type { ConidiadPreflightRuntimeIdentity } from './conidiad-profile-preflight'

/** What a Node slot's candidate must report: the pinned runtime, never a host Node. */
export const CONIDIAD_NODE_RUNTIME_IDENTITY: ConidiadPreflightRuntimeIdentity = {
  runtime: 'node',
  runtimeVersion: NODE_RUNTIME_PIN.version
}
