// Export only additions from older builds by subtracting prior migrations from a profile copy.
import type {
  ConidiadMigrationCatalogPayload,
  ConidiadMigrationDormantStatePayload,
  ConidiadMigrationManifest,
  ConidiadMigrationManifestSource
} from '../../../../../shared/conidiad-migration/conidiad-migration-manifest'
import type { FolderWorkspace } from '../../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { subtractConidiadSourceCatalogState } from './conidiad-source-catalog-subtraction'
import {
  collectConidiadMigrationUntransferredDependencyCensus,
  type ConidiadMigrationSourceDependencyCensus
} from '../sessions/conidiad-source-dependency-census'
import { subtractConidiadMigrationSourceDormantState } from '../dormancy/conidiad-source-dormant-subtraction'
import { collectConidiadMigrationSourceDormantState } from '../dormancy/conidiad-source-dormant-state'
import { subtractConidiadMigrationScopeWorkspaceSession } from '../sessions/conidiad-source-workspace-session-subtraction'

export type ConidiadMigrationDeltaView = {
  getRepos: () => Repo[]
  getFolderWorkspaces: () => FolderWorkspace[]
  getProjectGroups: () => ProjectGroup[]
  collectConidiadMigrationSourceDormantState: (
    source: ConidiadMigrationManifestSource,
    catalog: ConidiadMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ) => ConidiadMigrationDormantStatePayload
  inspectConidiadMigrationUntransferredDependencies: (
    manifest: ConidiadMigrationManifest
  ) => ConidiadMigrationSourceDependencyCensus
}

/** moved includes today's edits to previously migrated rows. */
export function createConidiadMigrationDeltaView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  moved: ConidiadMigrationManifest
): ConidiadMigrationDeltaView {
  const state = structuredClone(runtime.state)
  subtractConidiadSourceCatalogState(state, moved)
  subtractConidiadMigrationSourceDormantState(state, moved)
  // The server owns the moved projects' tabs now, even ones the older build left unmovable.
  subtractConidiadMigrationScopeWorkspaceSession(state, moved)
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
