import type { ConidiadMigrationManifest } from '../../../../../shared/conidiad-migration/conidiad-migration-manifest'
import type { PersistedState } from '../../../../../shared/conidia-profiles/persisted-state-types'
import { subtractConidiadSourceWorktreeMetadata } from '../worktrees/conidiad-source-worktree-metadata'
import { subtractConidiadMigrationSourceAutomationState } from '../automations/conidiad-source-automation-subtraction'
import { subtractConidiadMigrationSourceWorkspaceSession } from '../sessions/conidiad-source-workspace-session-subtraction'
import { subtractConidiadMigrationClientState } from '../clients/conidiad-source-client-subtraction'

/** Mutate a delta-view copy only. */
export function subtractConidiadMigrationSourceDormantState(
  state: PersistedState,
  manifest: ConidiadMigrationManifest
): void {
  // Include state a downgraded build added even when the manifest had none.
  subtractConidiadSourceWorktreeMetadata(state, manifest)
  subtractConidiadMigrationSourceAutomationState(state, manifest)
  const dormant = manifest.payload.dormantState
  if (!dormant) {
    return
  }
  dormant.worktreeLineage.forEach((entry) => delete state.worktreeLineageById[entry.sourceKey])
  dormant.workspaceLineage.forEach(
    (entry) => delete state.workspaceLineageByChildKey[entry.sourceKey]
  )
  for (const preset of dormant.sparsePresets) {
    const remaining = (state.sparsePresetsByRepo[preset.repoId] ?? []).filter(
      (entry) => entry.id !== preset.id
    )
    if (remaining.length > 0) {
      state.sparsePresetsByRepo[preset.repoId] = remaining
    } else {
      delete state.sparsePresetsByRepo[preset.repoId]
    }
  }
  for (const entry of dormant.retiredWorktreeNames) {
    delete state.retiredWorktreeNamesByRepo?.[entry.repoId]
  }
  subtractConidiadMigrationSourceWorkspaceSession(state, manifest)
  subtractConidiadMigrationClientState(state, manifest)
  // Retain snapshot files: the prior durable profile and rollback evidence can still reference them.
}
