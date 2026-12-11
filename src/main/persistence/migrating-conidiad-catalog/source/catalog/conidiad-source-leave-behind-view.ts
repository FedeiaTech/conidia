// Offer "Move anyway" only when a consent-free preview shows it clears the blockers.
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { collectConidiadMigrationUntransferredDependencyCensus } from '../sessions/conidiad-source-dependency-census'
import { collectConidiadMigrationSourceDormantState } from '../dormancy/conidiad-source-dormant-state'
import type { ConidiadMigrationDeltaView } from './conidiad-source-delta-view'

export function createConidiadMigrationLeaveBehindView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  targetId: string
): ConidiadMigrationDeltaView {
  // Read-only collectors make a shallow copy sufficient.
  const state = {
    ...runtime.state,
    sshTargets: runtime.state.sshTargets.map((target) =>
      target.id === targetId
        ? { ...target, managedServerLeaveBehind: { confirmedAt: new Date(0).toISOString() } }
        : target
    )
  }
  const storage = runtime.terminalScrollbackSnapshotStorage
  return {
    getRepos: () => state.repos,
    getFolderWorkspaces: () => state.folderWorkspaces,
    getProjectGroups: () => state.projectGroups,
    collectConidiadMigrationSourceDormantState: (source, catalog, destinationEnvironmentId) =>
      collectConidiadMigrationSourceDormantState(
        state,
        source,
        catalog,
        storage,
        destinationEnvironmentId
      ).payload,
    inspectConidiadMigrationUntransferredDependencies: (manifest) =>
      collectConidiadMigrationUntransferredDependencyCensus(state, manifest, storage)
  }
}
