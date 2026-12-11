// Commit receipts remain authoritative indefinitely; abandoned stages expire.
import { MAX_CONIDIAD_MIGRATION_IMPORT_RECEIPTS } from '../../../../shared/conidiad-migration/conidiad-migration-manifest-validation'
import type {
  ConidiadMigrationImportReceipt,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import { MAX_CONIDIAD_MIGRATION_EVICTED_RECEIPTS } from '../../../../shared/conidiad-migration/conidiad-migration-evicted-receipts'
import type { PersistedState } from '../../../../shared/conidia-profiles/persisted-state-types'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  conidiadMigrationStagingKey,
  type ConidiadMigrationRequestIdentity
} from '../blob-transfer/conidiad-migration-staged-file'

// Allow a week for clients that went offline mid-move.
export const CONIDIAD_MIGRATION_STAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function findConidiadMigrationImportReceipt(
  state: PersistedState,
  manifest: ConidiadMigrationManifest
): ConidiadMigrationImportReceipt | undefined {
  const receipt = state.conidiadMigrationImportReceipts?.find(
    (entry) => entry.migrationId === manifest.migrationId
  )
  if (receipt) {
    return receipt
  }
  const evicted = state.conidiadMigrationEvictedReceipts?.find(
    (entry) => entry.migrationId === manifest.migrationId
  )
  // Rebuild the remaining receipt fields from the manifest.
  return evicted
    ? {
        version: manifest.version,
        migrationId: evicted.migrationId,
        manifestSha256: evicted.manifestSha256,
        source: structuredClone(manifest.source),
        importedAt: evicted.importedAt,
        repositoryIds: manifest.payload.repositories.map((repo) => repo.id),
        projectGroupIds: manifest.payload.projectGroups.map((group) => group.id),
        folderWorkspaceIds: manifest.payload.folderWorkspaces.map((workspace) => workspace.id)
      }
    : undefined
}

/** Compact evicted receipts without losing proof of commit. */
export function recordConidiadMigrationImportReceipt(
  state: PersistedState,
  receipt: ConidiadMigrationImportReceipt
): void {
  const receipts = [...(state.conidiadMigrationImportReceipts ?? []), receipt]
  const overflow = receipts.length - MAX_CONIDIAD_MIGRATION_IMPORT_RECEIPTS
  if (overflow > 0) {
    state.conidiadMigrationEvictedReceipts = [
      ...(state.conidiadMigrationEvictedReceipts ?? []),
      ...receipts.slice(0, overflow).map(({ migrationId, manifestSha256, importedAt }) => ({
        migrationId,
        manifestSha256,
        importedAt
      }))
    ].slice(-MAX_CONIDIAD_MIGRATION_EVICTED_RECEIPTS)
  }
  state.conidiadMigrationImportReceipts = receipts.slice(-MAX_CONIDIAD_MIGRATION_IMPORT_RECEIPTS)
}

export function isLiveConidiadMigrationStage(stagedAt: string, now: number): boolean {
  return now - Date.parse(stagedAt) < CONIDIAD_MIGRATION_STAGE_TTL_MS
}

export function expireConidiadMigrationStages(state: PersistedState, now: number): boolean {
  const staged = state.conidiadMigrationStagedCatalogs ?? []
  const live = staged.filter((entry) => isLiveConidiadMigrationStage(entry.stagedAt, now))
  if (live.length === staged.length) {
    return false
  }
  state.conidiadMigrationStagedCatalogs = live
  return true
}

export type ConidiadMigrationCommitGenerationRuntime = Pick<
  StoreRuntimeState,
  'writeGeneration' | 'lastDurableWriteGeneration' | 'conidiadMigrationCommitWriteGenerations'
>

/** Call right after the commit's `scheduleSave`; `generationBefore` is read just before it. */
export function recordConidiadMigrationCommitWriteGeneration(
  runtime: ConidiadMigrationCommitGenerationRuntime,
  migration: ConidiadMigrationRequestIdentity,
  generationBefore: number
): void {
  // Suppressed saves never advance generation; only a disk-loaded receipt can prove durability.
  runtime.conidiadMigrationCommitWriteGenerations.set(
    conidiadMigrationStagingKey(migration),
    runtime.writeGeneration > generationBefore ? runtime.writeGeneration : Number.POSITIVE_INFINITY
  )
}

/** Require disk durability before consuming blobs a restart might need to retry. */
export function isConidiadMigrationCommitDurable(
  runtime: ConidiadMigrationCommitGenerationRuntime,
  migration: ConidiadMigrationRequestIdentity
): boolean {
  const key = conidiadMigrationStagingKey(migration)
  const required = runtime.conidiadMigrationCommitWriteGenerations.get(key)
  if (required === undefined) {
    return true
  }
  if (runtime.lastDurableWriteGeneration < required) {
    return false
  }
  runtime.conidiadMigrationCommitWriteGenerations.delete(key)
  return true
}
