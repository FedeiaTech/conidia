import { MAX_CONIDIAD_MIGRATION_STAGED_CATALOGS } from '../../../shared/conidiad-migration/conidiad-migration-staged-catalog-validation'
import { CONIDIAD_CATALOG_COMMIT_DOMAINS } from './catalog-commit/conidiad-catalog-commit-domains'
import { CONIDIAD_MIGRATION_MANIFEST_VERSION } from '../../../shared/conidiad-migration/conidiad-migration-manifest-validation'
import type {
  ConidiadMigrationCatalogAbortResult,
  ConidiadMigrationCatalogReference,
  ConidiadMigrationCatalogReferenceAbortResult,
  ConidiadMigrationCatalogState,
  ConidiadMigrationImportReceipt,
  ConidiadMigrationManifest
} from '../../../shared/conidiad-migration/conidiad-migration-manifest'
import type {
  ConidiadMigrationSnapshotChunkRequest,
  ConidiadMigrationSnapshotChunkResult
} from '../../../shared/conidiad-migration/conidiad-migration-scrollback'
import type {
  ConidiadMigrationBlobChunkRequest,
  ConidiadMigrationBlobChunkResult,
  ConidiadMigrationBlobDescriptor
} from '../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type { RepoLifecycleOperations } from '../loading-store/project-catalog/repo-lifecycle-operations'
import type { StoreRuntimeState } from '../loading-store/store-runtime-state'

import { scheduleSave } from '../loading-store/profile-writing/write-scheduling'
import type { WriteSchedulingOperations } from '../loading-store/profile-writing/write-scheduling'
import {
  applyPreparedConidiadMigrationCatalog,
  assertConidiadMigrationReceiptMatchesManifest,
  assertSameConidiadMigrationManifest,
  prepareConidiadMigrationCatalog,
  type PreparedConidiadMigrationCatalog
} from './catalog-commit/conidiad-catalog-records'
import {
  expireConidiadMigrationStages,
  findConidiadMigrationImportReceipt,
  isLiveConidiadMigrationStage,
  recordConidiadMigrationCommitWriteGeneration,
  recordConidiadMigrationImportReceipt,
  type ConidiadMigrationCommitGenerationRuntime
} from './catalog-commit/conidiad-catalog-receipt-ledger'
import {
  abortConidiadMigrationSnapshots,
  assertConidiadMigrationSnapshotsReady,
  commitConidiadMigrationSnapshots,
  inspectConidiadMigrationSnapshotUploads,
  pruneConidiadMigrationSnapshotStaging,
  stageConidiadMigrationSnapshotChunk
} from './terminal-history/conidiad-scrollback-snapshot-transfer'
import {
  abortConidiadMigrationBlobs,
  assertConidiadMigrationBlobSetMatches,
  assertConidiadMigrationBlobsReady,
  commitConidiadMigrationBlobs,
  inspectConidiadMigrationBlobUploads,
  pruneConidiadMigrationBlobStaging,
  stageConidiadMigrationBlobChunk
} from './blob-transfer/conidiad-migration-blob-staging'
import { withStagedAutomationRunHistory } from './catalog-commit/conidiad-staged-automation-run-history'
import { assertConidiadMigrationBlobContentsValid } from './blob-transfer/conidiad-migration-blob-installers'
import {
  abortConidiadMigrationCatalogByReference,
  committedMigrations,
  stagedManifests
} from './catalog-commit/conidiad-catalog-reference-abort'

type ConidiadCatalogImportRuntime = ConidiadMigrationCommitGenerationRuntime &
  Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage' | 'conidiadMigrationBlobRoot'>

const conidiadCatalogImportContext = Symbol('ConidiadCatalogImportPersistence')
type ConidiadCatalogImportContext = {
  runtime: ConidiadCatalogImportRuntime
  repos: RepoLifecycleOperations
  scheduling: WriteSchedulingOperations
}

// Manifests arrive parsed; the RPC boundary verified the digest over the bytes as sent.

export class ConidiadCatalogImportPersistence {
  readonly [conidiadCatalogImportContext]: ConidiadCatalogImportContext

  constructor(
    runtime: ConidiadCatalogImportRuntime,
    repos: RepoLifecycleOperations,
    scheduling: WriteSchedulingOperations
  ) {
    this[conidiadCatalogImportContext] = { runtime, repos, scheduling }
  }

  stageConidiadMigrationCatalog(
    manifest: ConidiadMigrationManifest,
    options: { now?: () => Date } = {}
  ): ConidiadMigrationCatalogState {
    const context = this[conidiadCatalogImportContext]
    const now = options.now ?? (() => new Date())
    if (expireConidiadMigrationStages(context.runtime.state, now().getTime())) {
      scheduleSave(context.scheduling, ['conidiadMigrationStagedCatalogs'])
    }
    pruneConidiadMigrationSnapshotStaging(
      stagedManifests(context.runtime.state),
      context.runtime.terminalScrollbackSnapshotStorage
    )
    pruneConidiadMigrationBlobStaging(
      stagedManifests(context.runtime.state),
      committedMigrations(context.runtime.state),
      context.runtime.conidiadMigrationBlobRoot
    )
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    prepareConidiadMigrationCatalog(manifest, context.runtime.state)
    if (current.state === 'staged') {
      return current
    }
    const staged = context.runtime.state.conidiadMigrationStagedCatalogs ?? []
    if (staged.length >= MAX_CONIDIAD_MIGRATION_STAGED_CATALOGS) {
      throw new Error('conidiad_migration_staging_capacity_exceeded')
    }
    const stagedAt = now().toISOString()
    context.runtime.state.conidiadMigrationStagedCatalogs = [
      ...staged,
      {
        version: CONIDIAD_MIGRATION_MANIFEST_VERSION,
        manifest: structuredClone(manifest),
        stagedAt
      }
    ]
    scheduleSave(context.scheduling, ['conidiadMigrationStagedCatalogs'])
    return stagedCatalogState(manifest, stagedAt, context.runtime)
  }

  stageConidiadMigrationSnapshotChunk(
    request: ConidiadMigrationSnapshotChunkRequest
  ): ConidiadMigrationSnapshotChunkResult {
    const context = this[conidiadCatalogImportContext]
    return stageConidiadMigrationSnapshotChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      storage: context.runtime.terminalScrollbackSnapshotStorage,
      request
    })
  }

  stageConidiadMigrationBlobChunk(
    request: ConidiadMigrationBlobChunkRequest
  ): ConidiadMigrationBlobChunkResult {
    const context = this[conidiadCatalogImportContext]
    return stageConidiadMigrationBlobChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      root: context.runtime.conidiadMigrationBlobRoot,
      request
    })
  }

  /** Omitted expectedBlobs preserves older senders' commit behavior. */
  commitStagedConidiadMigrationCatalog(
    manifest: ConidiadMigrationManifest,
    options: { now?: () => Date; expectedBlobs?: readonly ConidiadMigrationBlobDescriptor[] } = {}
  ): ConidiadMigrationCatalogState {
    const context = this[conidiadCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    if (current.state !== 'staged') {
      throw new Error('conidiad_migration_catalog_not_staged')
    }
    const blobRoot = context.runtime.conidiadMigrationBlobRoot
    assertConidiadMigrationSnapshotsReady(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    if (options.expectedBlobs) {
      assertConidiadMigrationBlobSetMatches(manifest, blobRoot, options.expectedBlobs)
    }
    assertConidiadMigrationBlobsReady(manifest, blobRoot)
    assertConidiadMigrationBlobContentsValid(manifest, blobRoot)
    const prepared = prepareConidiadMigrationCatalog(
      withStagedAutomationRunHistory(manifest, blobRoot),
      context.runtime.state
    )
    commitConidiadMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    commitConidiadMigrationBlobs(manifest, blobRoot)
    const receipt = commitPreparedCatalog(context, manifest, prepared, options.now)
    const generationBefore = context.runtime.writeGeneration
    scheduleSave(context.scheduling, CONIDIAD_CATALOG_COMMIT_DOMAINS)
    recordConidiadMigrationCommitWriteGeneration(context.runtime, manifest, generationBefore)
    return committedCatalogState(receipt)
  }

  abortStagedConidiadMigrationCatalog(
    manifest: ConidiadMigrationManifest
  ): ConidiadMigrationCatalogAbortResult {
    const context = this[conidiadCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed' || current.state === 'absent') {
      return { ...current, aborted: false }
    }
    // Staged rows are dormant and unreferenced outside this stage.
    context.runtime.state.conidiadMigrationStagedCatalogs = (
      context.runtime.state.conidiadMigrationStagedCatalogs ?? []
    ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
    abortConidiadMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    abortConidiadMigrationBlobs(manifest, context.runtime.conidiadMigrationBlobRoot)
    scheduleSave(context.scheduling, ['conidiadMigrationStagedCatalogs'])
    return { ...absentCatalogState(manifest), aborted: true }
  }

  /** Use the stored manifest when the source cannot send one. */
  abortStagedConidiadMigrationCatalogByReference(
    reference: ConidiadMigrationCatalogReference
  ): ConidiadMigrationCatalogReferenceAbortResult {
    return abortConidiadMigrationCatalogByReference(
      this[conidiadCatalogImportContext].runtime.state,
      reference,
      (manifest) => this.abortStagedConidiadMigrationCatalog(manifest)
    )
  }

  getConidiadMigrationCatalogState(manifest: ConidiadMigrationManifest): ConidiadMigrationCatalogState {
    const context = this[conidiadCatalogImportContext]
    return migrationCatalogState(context.runtime, manifest)
  }

  hasStagedConidiadMigrationCatalog(now: number = Date.now()): boolean {
    return (this[conidiadCatalogImportContext].runtime.state.conidiadMigrationStagedCatalogs ?? []).some(
      (entry) => isLiveConidiadMigrationStage(entry.stagedAt, now)
    )
  }
}

function commitPreparedCatalog(
  context: ConidiadCatalogImportContext,
  manifest: ConidiadMigrationManifest,
  prepared: PreparedConidiadMigrationCatalog,
  now?: () => Date
): ConidiadMigrationImportReceipt {
  applyPreparedConidiadMigrationCatalog(prepared, context.runtime.state, context.repos)
  const receipt: ConidiadMigrationImportReceipt = {
    version: CONIDIAD_MIGRATION_MANIFEST_VERSION,
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    source: structuredClone(manifest.source),
    importedAt: (now ?? (() => new Date()))().toISOString(),
    repositoryIds: prepared.repositories.map((repo) => repo.id),
    projectGroupIds: prepared.projectGroups.map((group) => group.id),
    folderWorkspaceIds: prepared.folderWorkspaces.map((workspace) => workspace.id)
  }
  context.runtime.state.conidiadMigrationStagedCatalogs = (
    context.runtime.state.conidiadMigrationStagedCatalogs ?? []
  ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
  recordConidiadMigrationImportReceipt(context.runtime.state, receipt)
  return receipt
}

function migrationCatalogState(
  runtime: ConidiadCatalogImportRuntime,
  manifest: ConidiadMigrationManifest
): ConidiadMigrationCatalogState {
  const { state } = runtime
  const receipt = findConidiadMigrationImportReceipt(state, manifest)
  if (receipt) {
    assertCommittedReceipt(receipt, manifest)
    return committedCatalogState(receipt)
  }
  const staged = state.conidiadMigrationStagedCatalogs?.find(
    (entry) => entry.manifest.migrationId === manifest.migrationId
  )
  if (!staged) {
    return absentCatalogState(manifest)
  }
  assertSameConidiadMigrationManifest(staged.manifest, manifest)
  return stagedCatalogState(manifest, staged.stagedAt, runtime)
}

// A committed receipt stays authoritative even after live rows and snapshots change.
function assertCommittedReceipt(
  receipt: ConidiadMigrationImportReceipt,
  manifest: ConidiadMigrationManifest
): void {
  if (receipt.manifestSha256 !== manifest.manifestSha256) {
    throw new Error('conidiad_migration_id_reused_with_different_manifest')
  }
  assertConidiadMigrationReceiptMatchesManifest(receipt, manifest)
}

function absentCatalogState(manifest: ConidiadMigrationManifest): ConidiadMigrationCatalogState {
  return {
    state: 'absent',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256
  }
}

function stagedCatalogState(
  manifest: ConidiadMigrationManifest,
  stagedAt: string,
  runtime: ConidiadCatalogImportRuntime
): ConidiadMigrationCatalogState {
  const snapshotUploads = inspectConidiadMigrationSnapshotUploads(
    manifest,
    runtime.terminalScrollbackSnapshotStorage
  )
  // Omit absent uploads to preserve older hosts' response shape.
  const blobUploads = inspectConidiadMigrationBlobUploads(manifest, runtime.conidiadMigrationBlobRoot)
  return {
    state: 'staged',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    stagedAt,
    ...(snapshotUploads ? { snapshotUploads } : {}),
    ...(blobUploads ? { blobUploads } : {})
  }
}

function committedCatalogState(receipt: ConidiadMigrationImportReceipt): ConidiadMigrationCatalogState {
  return {
    state: 'committed',
    migrationId: receipt.migrationId,
    manifestSha256: receipt.manifestSha256,
    receipt: structuredClone(receipt)
  }
}
