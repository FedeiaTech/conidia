import type {
  ConidiadMigrationCatalogAbortResult,
  ConidiadMigrationCatalogReference,
  ConidiadMigrationCatalogReferenceAbortResult,
  ConidiadMigrationCatalogState,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import type { ConidiadMigrationBlobDescriptor } from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type { Store } from '../../../persistence/loading-store/store'

/** A moved history waits while a shell runs in its worktree: that shell would overwrite it. */
type WorktreeHasLiveShells = (worktreeId: string) => boolean

type ConidiadMigrationCatalogFlushStore = Partial<Pick<Store, 'flushPendingOrThrowAsync'>>
type ConidiadMigrationCatalogStageStore = ConidiadMigrationCatalogFlushStore &
  Partial<Pick<Store, 'stageConidiadMigrationCatalog'>>
type ConidiadMigrationCatalogCommitStore = ConidiadMigrationCatalogFlushStore &
  Partial<Pick<Store, 'commitStagedConidiadMigrationCatalog' | 'installConidiadMigrationReceivedBlobs'>>
type ConidiadMigrationCatalogAbortStore = ConidiadMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedConidiadMigrationCatalog'>>
type ConidiadMigrationCatalogAbortByReferenceStore = ConidiadMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedConidiadMigrationCatalogByReference'>>

export async function stageConidiadMigrationCatalogDurably(args: {
  store: ConidiadMigrationCatalogStageStore
  manifest: ConidiadMigrationManifest
  signal?: AbortSignal
}): Promise<ConidiadMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.stageConidiadMigrationCatalog!(args.manifest)
  await flushMigrationState(args.store, args.signal)
  return result
}

export async function commitStagedConidiadMigrationCatalogDurably(args: {
  store: ConidiadMigrationCatalogCommitStore
  manifest: ConidiadMigrationManifest
  signal?: AbortSignal
  expectedBlobs?: readonly ConidiadMigrationBlobDescriptor[]
  onDurableCommit: () => void
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): Promise<ConidiadMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.commitStagedConidiadMigrationCatalog!(
    args.manifest,
    args.expectedBlobs ? { expectedBlobs: args.expectedBlobs } : {}
  )
  await flushMigrationState(args.store, args.signal)
  args.onDurableCommit()
  installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  return result
}

/** After the durable commit, on its retries and state queries; the store load retries too. */
function installReceivedBlobs(
  store: Partial<Pick<Store, 'installConidiadMigrationReceivedBlobs'>>,
  manifest: ConidiadMigrationManifest,
  worktreeHasLiveShells: WorktreeHasLiveShells | undefined
): void {
  try {
    store.installConidiadMigrationReceivedBlobs?.(manifest, { worktreeHasLiveShells })
  } catch (error) {
    // The catalog is committed; a failed install keeps its blob for the next retry.
    console.error('[conidiad-migration] installing received blobs failed:', error)
  }
}

export async function abortStagedConidiadMigrationCatalogDurably(args: {
  store: ConidiadMigrationCatalogAbortStore
  manifest: ConidiadMigrationManifest
  signal?: AbortSignal
}): Promise<ConidiadMigrationCatalogAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedConidiadMigrationCatalog!(args.manifest)
  // An already-absent retry may follow an in-memory abort whose flush failed.
  if (result.state === 'absent') {
    await flushMigrationState(args.store, args.signal)
    return { ...result, durableAbsent: true }
  }
  return result
}

export async function abortStagedConidiadMigrationCatalogByReferenceDurably(args: {
  store: ConidiadMigrationCatalogAbortByReferenceStore
  reference: ConidiadMigrationCatalogReference
  signal?: AbortSignal
}): Promise<ConidiadMigrationCatalogReferenceAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedConidiadMigrationCatalogByReference!(args.reference)
  await flushMigrationState(args.store, args.signal)
  // Either answer is flushed first, so a source that cannot re-send the manifest may act on it.
  return result.state === 'absent'
    ? { ...result, durableAbsent: true }
    : { ...result, durableCommitted: true }
}

export function getConidiadMigrationCatalogState(args: {
  store: Partial<
    Pick<Store, 'getConidiadMigrationCatalogState' | 'installConidiadMigrationReceivedBlobs'>
  >
  manifest: ConidiadMigrationManifest
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): ConidiadMigrationCatalogState {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.getConidiadMigrationCatalogState!(args.manifest)
  if (result.state === 'committed') {
    installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  }
  return result
}

function flushMigrationState(
  store: ConidiadMigrationCatalogFlushStore,
  signal?: AbortSignal
): Promise<void> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  return store.flushPendingOrThrowAsync!({
    signal,
    drainToStableGeneration: false
  })
}
