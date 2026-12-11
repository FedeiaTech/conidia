import type {
  ConidiadMigrationCatalogAbortResult,
  ConidiadMigrationCatalogReference,
  ConidiadMigrationCatalogReferenceAbortResult,
  ConidiadMigrationCatalogState,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import type {
  ConidiadMigrationSnapshotChunkRequest,
  ConidiadMigrationSnapshotChunkResult
} from '../../../../shared/conidiad-migration/conidiad-migration-scrollback'
import type {
  ConidiadMigrationBlobChunkRequest,
  ConidiadMigrationBlobChunkResult,
  ConidiadMigrationBlobDescriptor
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import {
  abortStagedConidiadMigrationCatalogByReferenceDurably,
  abortStagedConidiadMigrationCatalogDurably,
  commitStagedConidiadMigrationCatalogDurably,
  getConidiadMigrationCatalogState,
  stageConidiadMigrationCatalogDurably
} from './conidiad-migration-catalog-import'
import { ConidiaRuntimeWithResolveExitWaiters } from '../../terminal/wait/terminal-wait-settlements'
import type { RuntimeStore } from '../../construction/runtime-store-contract'

type MigrationStoreKey =
  | 'stageConidiadMigrationCatalog'
  | 'commitStagedConidiadMigrationCatalog'
  | 'stageConidiadMigrationSnapshotChunk'
  | 'stageConidiadMigrationBlobChunk'
  | 'abortStagedConidiadMigrationCatalog'
  | 'abortStagedConidiadMigrationCatalogByReference'
  | 'getConidiadMigrationCatalogState'
  | 'flushPendingOrThrowAsync'

export abstract class ConidiaRuntimeWithMigrationCatalog extends ConidiaRuntimeWithResolveExitWaiters {
  async stageConidiadMigrationCatalog(
    manifest: ConidiadMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<ConidiadMigrationCatalogState> {
    return stageConidiadMigrationCatalogDurably({
      store: this.requireMigrationStore('stageConidiadMigrationCatalog', 'flushPendingOrThrowAsync'),
      manifest,
      signal: options.signal
    })
  }

  async commitStagedConidiadMigrationCatalog(
    manifest: ConidiadMigrationManifest,
    options: {
      signal?: AbortSignal
      expectedBlobs?: readonly ConidiadMigrationBlobDescriptor[]
    } = {}
  ): Promise<ConidiadMigrationCatalogState> {
    return commitStagedConidiadMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'commitStagedConidiadMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal,
      expectedBlobs: options.expectedBlobs,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells,
      onDurableCommit: () => {
        this.invalidateResolvedWorktreeCache()
        this.notifyReposChanged()
      }
    })
  }

  stageConidiadMigrationSnapshotChunk(
    request: ConidiadMigrationSnapshotChunkRequest
  ): ConidiadMigrationSnapshotChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageConidiadMigrationSnapshotChunk')
      .stageConidiadMigrationSnapshotChunk!(request)
  }

  stageConidiadMigrationBlobChunk(
    request: ConidiadMigrationBlobChunkRequest
  ): ConidiadMigrationBlobChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageConidiadMigrationBlobChunk').stageConidiadMigrationBlobChunk!(
      request
    )
  }

  async abortStagedConidiadMigrationCatalog(
    manifest: ConidiadMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<ConidiadMigrationCatalogAbortResult> {
    return abortStagedConidiadMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'abortStagedConidiadMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal
    })
  }

  async abortStagedConidiadMigrationCatalogByReference(
    reference: ConidiadMigrationCatalogReference,
    options: { signal?: AbortSignal } = {}
  ): Promise<ConidiadMigrationCatalogReferenceAbortResult> {
    return abortStagedConidiadMigrationCatalogByReferenceDurably({
      store: this.requireMigrationStore(
        'abortStagedConidiadMigrationCatalogByReference',
        'flushPendingOrThrowAsync'
      ),
      reference,
      signal: options.signal
    })
  }

  getConidiadMigrationCatalogState(manifest: ConidiadMigrationManifest): ConidiadMigrationCatalogState {
    return getConidiadMigrationCatalogState({
      store: this.requireMigrationStore('getConidiadMigrationCatalogState'),
      manifest,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  /** Install deferred migrated history after host-shell discovery; unanswered inventory retries on the next catalog query. */
  async installPendingConidiadMigrationShellHistory(): Promise<void> {
    const store = this.store
    // Every daemon start calls this; no pending blobs must cost no inventory.
    if (
      !store?.installPendingConidiadMigrationReceivedBlobs ||
      !store.hasPendingConidiadMigrationShellHistory?.()
    ) {
      return
    }
    // Inventory first to find restart-surviving shells; real worktrees preserve their restored orchestration receipts.
    if (
      this.ptyController?.listProcesses &&
      !(await this.refreshPtyWorktreeRecordsWithControllerInventory([
        ...(await this.getResolvedWorktreeMap()).values()
      ]))
    ) {
      console.warn('[conidiad-migration] shell history waits: the terminal inventory did not answer')
      return
    }
    store.installPendingConidiadMigrationReceivedBlobs({
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  override onPtyExit(
    ...args: Parameters<ConidiaRuntimeWithResolveExitWaiters['onPtyExit']>
  ): ReturnType<ConidiaRuntimeWithResolveExitWaiters['onPtyExit']> {
    const worktreeId = this.ptysById.get(args[0])?.worktreeId
    const result = super.onPtyExit(...args)
    if (worktreeId) {
      try {
        this.store?.installDeferredConidiadMigrationShellHistory?.(worktreeId, {
          worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
        })
      } catch (error) {
        console.error('[conidiad-migration] installing deferred shell history failed:', error)
      }
    }
    return result
  }

  // Migrated history belongs here; same-id SSH twins never write it.
  private readonly migrationWorktreeHasLiveShells = (worktreeId: string): boolean =>
    this.getLivePtyIdsForWorktree(worktreeId, undefined, { resolvedConnectionId: null }).size > 0

  // Check the captured Store, not a potentially different virtual return.
  private requireMigrationStore(...methods: MigrationStoreKey[]): RuntimeStore {
    const store = this.store
    if (!store || methods.some((method) => typeof store[method] !== 'function')) {
      throw new Error('runtime_unavailable')
    }
    return this.requireStore()
  }
}
