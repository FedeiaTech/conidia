/** Registered destinations must abort/prove empty, then unregister before fence release so later starts cannot reclaim the host. Never-registered destinations held nothing. */
import { removeManagedConidiadEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-conidiad-store'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { closeConidiadManagedTunnel } from '../../lifecycle/conidiad-managed-tunnel'
import {
  abortConidiadMigrationCutover,
  type ConidiadMigrationAbortResult,
  type ConidiadMigrationCutoverContext,
  type ConidiadMigrationDestinationCatalog
} from './conidiad-migration-cutover-coordinator'
import { findConidiadMigrationSourceCutoverForTarget } from '../../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import {
  releaseConidiadMigrationFence,
  releaseUndeployedMigrationFence
} from '../../../ssh/migration-source/conidiad-migration-source-fence'

export async function abandonConidiadConversion(args: {
  userDataPath: string
  store: ConidiadMigrationCutoverContext['store']
  claims: ConidiadMigrationCutoverContext['claims']
  targetId: string
  destinationFor: (environment: KnownRuntimeEnvironment) => ConidiadMigrationDestinationCatalog
}): Promise<ConidiadMigrationAbortResult | 'none'> {
  const cutover = findConidiadMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Committed delta chains resolve only through the delta flow.
  if (!cutover || cutover.supersedesMigrationId) {
    return 'none'
  }
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  const environment = (await listEnvironments(args.userDataPath)).find(
    (entry) => entry.id === cutover.destinationEnvironmentId
  )
  if (!environment) {
    await releaseUndeployedMigrationFence({ ...args, isDestinationRegistered: isRegistered })
    return 'none'
  }
  const context = { ...args, destination: args.destinationFor(environment) }
  return abortConidiadMigrationCutover(context, cutover.migrationId, async (aborted) => {
    await closeConidiadManagedTunnel(environment.id).catch(() => undefined)
    await removeManagedConidiadEnvironment(args.userDataPath, environment.id)
    await releaseConidiadMigrationFence(context, aborted)
  })
}
