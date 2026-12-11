import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { resolveConidiadDeploymentTargetFacts } from '../install/conidiad-deployment-target'
import { ConidiadHostUnsupportedError } from '../../conidiad/diagnostics/conidiad-host-unavailable'
import type { ConidiadHostTransport } from '../install/conidiad-host-transport'
import { pinnedRuntimeTargetForHost } from '../install/pinned-runtime-host-target'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** Lets a caller that knows the host kind add its own fix; the message is the one SSH shows. */
export class ConidiadHostGlibcUnsupportedError extends ConidiadHostUnsupportedError {
  constructor(target: string, glibc: string) {
    super(`No Conidia runtime supports ${target} with glibc ${glibc}.`)
  }
}

export async function resolveConidiadRuntimeTarget(options: {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  exec?: (command: string) => Promise<string>
}): Promise<NodeRuntimeTarget> {
  const facts = await resolveConidiadDeploymentTargetFacts(options)
  const target = pinnedRuntimeTargetForHost(facts)
  if (!target) {
    const glibc = facts.glibc ? `${facts.glibc.major}.${facts.glibc.minor}` : 'unknown'
    throw new ConidiadHostGlibcUnsupportedError(facts.target, glibc)
  }
  return target
}
