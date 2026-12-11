import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { ConidiadManagedServing } from './conidiad-managed-serving'
import { verifyManagedTunnelServing } from './conidiad-managed-tunnel'

/** Return unverifiable on failures rather than throwing. */
export function verifyConidiadManagedServing(
  userDataPath: string,
  selector: string
): Promise<ConidiadManagedServing> {
  return Promise.resolve()
    .then(async () => verifyManagedTunnelServing(await resolveEnvironment(userDataPath, selector)))
    .catch((error: unknown) => ({ state: 'unverifiable', detail: String(error) }))
}
