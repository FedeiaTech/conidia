/** Keep source authority until durable destination commit. Verify the fenced export before stage/commit; resolve lost replies by catalog reads and persist journal transitions before returning. Never release a committed destination. */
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
  ConidiadMigrationBlobChunkResult
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type {
  ConidiadMigrationSourceCutover,
  ConidiadMigrationSourceCutoverPhase
} from '../../../../shared/conidiad-migration/conidiad-migration-source-cutover'
import { resolveDurableConidiadCatalogMutation } from './conidiad-catalog-durable-mutation'
import { CONIDIAD_MIGRATION_DESTINATION_UNSUPPORTED } from '../catalog/conidiad-migration-request'
import { conidiadMigrationRequestFits } from '../catalog/conidiad-migration-request-budget'
import { computeConidiadMigrationManifestSha256 } from '../../../conidiad/migration/conidiad-migration-manifest-digest'
import {
  listConidiadMigrationSourceCutovers,
  writeConidiadMigrationSourceCutover
} from '../../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import type { ConidiadMigrationSourceCutoverPort } from './conidiad-migration-source'
import {
  transferConidiadMigrationSnapshots,
  type ConidiadMigrationSnapshotSource
} from '../transfers/conidiad-migration-snapshot-coordinator'
import {
  exportedConidiadMigrationBlobSource,
  transferConidiadMigrationBlobs
} from '../transfers/conidiad-migration-blob-coordinator'
import type { ConidiadMigrationExportedBlob } from '../../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-migration-manifest-export'
import type { ConidiadMigrationPreflightStore } from '../../../ssh/targets/ssh-target-conidiad-preflight'
import { sshRelayMigrationCutoverPort } from '../../../ssh/migration-source/conidiad-migration-ssh-relay-source'
import type { SshTargetConidiadClaims } from '../../../ssh/targets/ssh-target-conidiad-claims'

export type ConidiadMigrationDestinationCatalog = {
  readState: (manifest: ConidiadMigrationManifest) => Promise<ConidiadMigrationCatalogState>
  stage: (manifest: ConidiadMigrationManifest) => Promise<ConidiadMigrationCatalogState>
  commit: (manifest: ConidiadMigrationManifest) => Promise<ConidiadMigrationCatalogState>
  abort: (manifest: ConidiadMigrationManifest) => Promise<ConidiadMigrationCatalogAbortResult>
  /** Use identity-only abort when the journal's full manifest cannot fit a request. */
  abortByReference: (
    manifest: ConidiadMigrationCatalogReference
  ) => Promise<ConidiadMigrationCatalogReferenceAbortResult>
  stageChunk: (
    request: ConidiadMigrationSnapshotChunkRequest
  ) => Promise<ConidiadMigrationSnapshotChunkResult>
  /** Read fresh before blobs are sent: each blob kind needs its own capability. */
  readCapabilities: () => Promise<readonly string[]>
  stageBlobChunk: (
    request: ConidiadMigrationBlobChunkRequest
  ) => Promise<ConidiadMigrationBlobChunkResult>
}

export type ConidiadMigrationCutoverContext = {
  userDataPath: string
  store: ConidiadMigrationPreflightStore & ConidiadMigrationSnapshotSource
  claims: SshTargetConidiadClaims
  destination: ConidiadMigrationDestinationCatalog
  /** Rebuild copied stores for each check so concurrent edits remain visible. */
  freshSource?: () => ConidiadMigrationPreflightStore
  /** The fenced source; defaults to the relay-era SSH target the journal names. */
  source?: ConidiadMigrationSourceCutoverPort
  now?: () => Date
}

function cutoverSource(context: ConidiadMigrationCutoverContext): ConidiadMigrationSourceCutoverPort {
  return context.source ?? sshRelayMigrationCutoverPort(context)
}

export async function stageConidiadMigrationDestination(
  context: ConidiadMigrationCutoverContext,
  migrationId: string
): Promise<ConidiadMigrationSourceCutover> {
  let cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return cutover
  }
  const blobs = assertSourceUnchanged(context, cutover)
  const { destination } = context
  const read = await destination.readState(cutover.manifest)
  const state =
    read.state === 'committed'
      ? await confirmDurableCommit(destination, cutover.manifest)
      : await resolveDurableConidiadCatalogMutation(
          () => destination.stage(cutover.manifest),
          () => destination.readState(cutover.manifest),
          (observed) => observed.state !== 'absent'
        )
  cutover = recordObservedState(context, cutover, state)
  if (state.state === 'staged') {
    await transferConidiadMigrationSnapshots({
      source: context.store,
      manifest: cutover.manifest,
      state,
      destination: { readState: destination.readState, stageChunk: destination.stageChunk }
    })
    await transferConidiadMigrationBlobs({
      source: exportedConidiadMigrationBlobSource(blobs),
      manifest: cutover.manifest,
      blobs: blobs.map((blob) => blob.descriptor),
      destination: {
        readCapabilities: destination.readCapabilities,
        readState: destination.readState,
        stageChunk: destination.stageBlobChunk
      }
    })
  }
  return cutover
}

export async function commitConidiadMigrationDestination(
  context: ConidiadMigrationCutoverContext,
  migrationId: string
): Promise<ConidiadMigrationSourceCutover> {
  const staged = await stageConidiadMigrationDestination(context, migrationId)
  if (staged.phase !== 'destination-staged') {
    return staged
  }
  assertSourceUnchanged(context, staged)
  const { destination } = context
  // A lost commit reply may hide success; catalog read decides the next step.
  const state = await resolveDurableConidiadCatalogMutation(
    () => destination.commit(staged.manifest),
    () => destination.readState(staged.manifest),
    (observed) => observed.state === 'committed'
  )
  if (state.state !== 'committed') {
    throw new Error(`conidiad_migration_commit_not_committed:${state.state}`)
  }
  return recordObservedState(context, staged, state)
}

export type ConidiadMigrationAbortResult =
  | { outcome: 'released'; evidence: 'catalog-absent' | 'destination-unsupported' }
  | { outcome: 'refused'; code: string; reason: string }

/** Release only on proven destination absence; default drops journal/fence, while delta moves retain the fence. */
export async function abortConidiadMigrationCutover(
  context: ConidiadMigrationCutoverContext,
  migrationId: string,
  release: (cutover: ConidiadMigrationSourceCutover) => Promise<void> = (cutover) =>
    cutoverSource(context).releaseFence(cutover)
): Promise<ConidiadMigrationAbortResult> {
  const cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return committedRefusal()
  }
  const { destination } = context
  // Older journals can hold oversized manifests, and rolled-back builds drop unknown fields from newer manifests;
  // identity-only abort must still release them.
  if (
    !conidiadMigrationRequestFits({ manifest: cutover.manifest }) ||
    !manifestDigestMatches(cutover.manifest)
  ) {
    const aborted = await destination.abortByReference(cutover.manifest)
    if (aborted.state === 'committed') {
      return committedRefusal()
    }
    await release(cutover)
    return { outcome: 'released', evidence: 'catalog-absent' }
  }
  let state: ConidiadMigrationCatalogState
  try {
    state = await destination.readState(cutover.manifest)
  } catch (error) {
    // Unsupported proves absence only before any stage could have landed.
    if (isDestinationUnsupported(error) && cutover.phase === 'source-fenced') {
      await release(cutover)
      return { outcome: 'released', evidence: 'destination-unsupported' }
    }
    throw error
  }
  if (state.state !== 'committed') {
    state = await abortWithRecovery(destination, cutover.manifest)
  }
  if (state.state === 'committed') {
    recordObservedState(context, cutover, await confirmDurableCommit(destination, cutover.manifest))
    return committedRefusal()
  }
  if (state.state !== 'absent') {
    throw new Error(`conidiad_migration_abort_not_absent:${state.state}`)
  }
  await release(cutover)
  return { outcome: 'released', evidence: 'catalog-absent' }
}

/** Committed reads may be unflushed memory; require the idempotent commit acknowledgement to prove durability. */
export async function confirmDurableCommit(
  destination: ConidiadMigrationDestinationCatalog,
  manifest: ConidiadMigrationManifest
): Promise<ConidiadMigrationCatalogState> {
  const state = await destination.commit(manifest)
  if (state.state !== 'committed') {
    throw new Error(`conidiad_migration_commit_not_committed:${state.state}`)
  }
  return state
}

function assertSourceUnchanged(
  context: ConidiadMigrationCutoverContext,
  cutover: ConidiadMigrationSourceCutover
): ConidiadMigrationExportedBlob[] {
  return cutoverSource(context).verifyFence(cutover)
}

/** Persist observed state before returning. */
function recordObservedState(
  context: ConidiadMigrationCutoverContext,
  cutover: ConidiadMigrationSourceCutover,
  state: ConidiadMigrationCatalogState
): ConidiadMigrationSourceCutover {
  if (state.state === 'absent') {
    throw new Error('conidiad_migration_destination_catalog_absent')
  }
  if (
    state.migrationId !== cutover.migrationId ||
    state.manifestSha256 !== cutover.manifestSha256
  ) {
    throw new Error('conidiad_migration_destination_state_mismatch')
  }
  if (
    state.state === 'committed' &&
    (state.receipt.migrationId !== cutover.migrationId ||
      state.receipt.manifestSha256 !== cutover.manifestSha256)
  ) {
    throw new Error('conidiad_migration_destination_receipt_mismatch')
  }
  const phase: ConidiadMigrationSourceCutoverPhase =
    state.state === 'committed' ? 'destination-committed' : 'destination-staged'
  if (phase === cutover.phase) {
    return cutover
  }
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    // Never regress a proven commit.
    return cutover
  }
  const next: ConidiadMigrationSourceCutover = {
    ...cutover,
    phase,
    updatedAt: (context.now ?? (() => new Date()))().toISOString()
  }
  writeConidiadMigrationSourceCutover(context.userDataPath, next)
  return next
}

/** Aborts staging; a failed abort is decided by a re-read, never assumed. */
export async function abortWithRecovery(
  destination: ConidiadMigrationDestinationCatalog,
  manifest: ConidiadMigrationManifest
): Promise<ConidiadMigrationCatalogState> {
  try {
    return await destination.abort(manifest)
  } catch (abortError) {
    try {
      const observed = await destination.readState(manifest)
      if (observed.state === 'committed') {
        return observed
      }
      if (observed.state === 'absent') {
        // Absent reads may predate flush; repeat abort to prove durable absence.
        return await destination.abort(manifest)
      }
    } catch {
      // Keep the original failure and fence while abort remains unverifiable.
    }
    throw abortError
  }
}

function requireCutover(userDataPath: string, migrationId: string): ConidiadMigrationSourceCutover {
  const cutover = listConidiadMigrationSourceCutovers(userDataPath).find(
    (entry) => entry.migrationId === migrationId
  )
  if (!cutover) {
    throw new Error('conidiad_migration_source_cutover_not_found')
  }
  return cutover
}

function committedRefusal(): ConidiadMigrationAbortResult {
  return {
    outcome: 'refused',
    code: 'conidiad_migration_committed_source_cannot_be_released',
    reason: 'This host’s Conidia server already holds this migration; it can only move forward.'
  }
}

function manifestDigestMatches(manifest: ConidiadMigrationManifest): boolean {
  const { manifestSha256, ...unsigned } = manifest
  return computeConidiadMigrationManifestSha256(unsigned) === manifestSha256
}

function isDestinationUnsupported(error: unknown): boolean {
  return error instanceof Error && error.message === CONIDIAD_MIGRATION_DESTINATION_UNSUPPORTED
}
