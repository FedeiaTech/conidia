// Export copies of relay-hosted SSH state without mutating source rows.
import {
  CONIDIAD_MIGRATION_SCROLLBACK_CHUNK_BYTES,
  type ConidiadMigrationTerminalScrollbackSnapshot
} from '../../../../../shared/conidiad-migration/conidiad-migration-scrollback'
import type {
  ConidiadMigrationCatalogPayload,
  ConidiadMigrationDormantStatePayload,
  ConidiadMigrationManifest,
  ConidiadMigrationManifestSource
} from '../../../../../shared/conidiad-migration/conidiad-migration-manifest'
import { assertConidiadMigrationManifestDigest } from '../../../../conidiad/migration/conidiad-migration-manifest-digest'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import {
  collectConidiadMigrationUntransferredDependencyCensus,
  type ConidiadMigrationSourceDependencyCensus
} from '../sessions/conidiad-source-dependency-census'
import {
  collectConidiadMigrationSourceDormantState,
  type ConidiadMigrationSourceDormantInspection
} from '../dormancy/conidiad-source-dormant-state'
import { readConidiadMigrationSourceScrollbackChunk } from '../scrollback/conidiad-source-scrollback-state'
import {
  createConidiadMigrationDeltaView,
  type ConidiadMigrationDeltaView
} from './conidiad-source-delta-view'
import { syncConidiadMigrationScrollbackRetention } from '../scrollback/conidiad-source-scrollback-retention'
import { createConidiadMigrationLeaveBehindView } from './conidiad-source-leave-behind-view'
import {
  collectConidiadMigrationSourceDrafts,
  type ConidiadMigrationSourceDrafts
} from '../worktrees/conidiad-source-draft-rename'

type ConidiadSourceExportRuntime = Pick<
  StoreRuntimeState,
  'state' | 'terminalScrollbackSnapshotStorage' | 'retainedScrollbackRefsByMigrationId'
>

const conidiadSourceExportContext = Symbol('ConidiadSourceExportPersistence')

export class ConidiadSourceExportPersistence {
  readonly [conidiadSourceExportContext]: ConidiadSourceExportRuntime

  constructor(runtime: ConidiadSourceExportRuntime) {
    this[conidiadSourceExportContext] = runtime
  }

  collectConidiadMigrationSourceDormantState(
    source: ConidiadMigrationManifestSource,
    catalog: ConidiadMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ): ConidiadMigrationDormantStatePayload {
    const runtime = this[conidiadSourceExportContext]
    return collectConidiadMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId
    ).payload
  }

  /** The export plus what it could not carry, for a move that must refuse rather than drop rows. */
  inspectConidiadMigrationSourceDormantState(
    source: ConidiadMigrationManifestSource,
    catalog: ConidiadMigrationCatalogPayload,
    destinationEnvironmentId?: string,
    daemonHistoryLeaf?: (tabId: string, leafId: string) => boolean
  ): ConidiadMigrationSourceDormantInspection {
    const runtime = this[conidiadSourceExportContext]
    return collectConidiadMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId,
      daemonHistoryLeaf
    )
  }

  collectConidiadMigrationSourceDrafts(manifest: ConidiadMigrationManifest): ConidiadMigrationSourceDrafts {
    return collectConidiadMigrationSourceDrafts(this[conidiadSourceExportContext].state, manifest)
  }

  createConidiadMigrationDeltaView(moved: ConidiadMigrationManifest): ConidiadMigrationDeltaView {
    return createConidiadMigrationDeltaView(this[conidiadSourceExportContext], moved)
  }

  /** Preview "Move anyway" without recording consent. */
  createConidiadMigrationLeaveBehindView(targetId: string): ConidiadMigrationDeltaView {
    return createConidiadMigrationLeaveBehindView(this[conidiadSourceExportContext], targetId)
  }

  inspectConidiadMigrationUntransferredDependencies(
    manifest: ConidiadMigrationManifest
  ): ConidiadMigrationSourceDependencyCensus {
    const runtime = this[conidiadSourceExportContext]
    return collectConidiadMigrationUntransferredDependencyCensus(
      runtime.state,
      manifest,
      runtime.terminalScrollbackSnapshotStorage
    )
  }

  /** Retain unfinished migrations' snapshots even if their tabs close. */
  syncConidiadMigrationScrollbackRetention(pending: readonly ConidiadMigrationManifest[]): void {
    syncConidiadMigrationScrollbackRetention(this[conidiadSourceExportContext], pending)
  }

  /** Verify snapshot bytes against the signed manifest so changed buffers cannot be transferred. */
  readConidiadMigrationSourceSnapshotChunk(
    manifest: ConidiadMigrationManifest,
    ref: string,
    offset: number
  ): { bytesBase64: string; totalBytes: number; eof: boolean } {
    assertConidiadMigrationManifestDigest(manifest)
    const descriptor: ConidiadMigrationTerminalScrollbackSnapshot | undefined =
      manifest.payload.dormantState?.terminalScrollbackSnapshots?.find((entry) => entry.ref === ref)
    if (!descriptor) {
      throw new Error('conidiad_migration_source_snapshot_unknown')
    }
    const runtime = this[conidiadSourceExportContext]
    return readConidiadMigrationSourceScrollbackChunk({
      state: runtime.state,
      descriptor,
      retained: [...runtime.retainedScrollbackRefsByMigrationId.values()].some((refs) =>
        refs.has(ref)
      ),
      offset,
      length: CONIDIAD_MIGRATION_SCROLLBACK_CHUNK_BYTES,
      storage: runtime.terminalScrollbackSnapshotStorage
    })
  }
}
