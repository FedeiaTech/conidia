/** Check every blob kind against destination capabilities before uploading. Resume from staged offsets and confirm lost acknowledgements by re-reading state; never assume delivery or silently omit unsupported data. */
import {
  CONIDIAD_MIGRATION_BLOB_CHUNK_BYTES,
  type ConidiadMigrationBlobChunkRequest,
  type ConidiadMigrationBlobChunkResult,
  type ConidiadMigrationBlobDescriptor,
  assertConidiadMigrationBlobSet,
  findUnsupportedMigrationBlobKind,
  conidiadMigrationBlobIdentity,
  conidiadMigrationBlobKindUnsupportedBlocker,
  sameConidiadMigrationBlob
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type {
  ConidiadMigrationCatalogState,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'

export type ConidiadMigrationBlobSource = {
  /** Return the descriptor's exact hashed bytes at offset, up to maxBytes. */
  readChunk: (
    descriptor: ConidiadMigrationBlobDescriptor,
    offset: number,
    maxBytes: number
  ) => Promise<Buffer>
}

export type ConidiadMigrationBlobDestination = {
  readCapabilities: () => Promise<readonly string[]>
  readState: (manifest: ConidiadMigrationManifest) => Promise<ConidiadMigrationCatalogState>
  stageChunk: (request: ConidiadMigrationBlobChunkRequest) => Promise<ConidiadMigrationBlobChunkResult>
}

/** Serve exported bytes, refusing any descriptor they were not exported as. */
export function exportedConidiadMigrationBlobSource(
  blobs: readonly { descriptor: ConidiadMigrationBlobDescriptor; bytes: Buffer }[]
): ConidiadMigrationBlobSource {
  return {
    readChunk: async (descriptor, offset, maxBytes) => {
      const blob = blobs.find((entry) => sameConidiadMigrationBlob(entry.descriptor, descriptor))
      if (!blob) {
        throw new Error(`conidiad_migration_source_blob_changed:${descriptor.blobKind}`)
      }
      return blob.bytes.subarray(offset, offset + maxBytes)
    }
  }
}

type ConidiadMigrationBlobTransfer = {
  source: ConidiadMigrationBlobSource
  manifest: ConidiadMigrationManifest
  blobs: readonly ConidiadMigrationBlobDescriptor[]
  destination: ConidiadMigrationBlobDestination
}

type StagedCatalogState = Extract<ConidiadMigrationCatalogState, { state: 'staged' }>

export async function transferConidiadMigrationBlobs(
  transfer: ConidiadMigrationBlobTransfer
): Promise<void> {
  if (transfer.blobs.length === 0) {
    return
  }
  assertConidiadMigrationBlobSet(transfer.blobs)
  const unsupported = findUnsupportedMigrationBlobKind(
    transfer.blobs,
    await transfer.destination.readCapabilities()
  )
  if (unsupported) {
    throw new Error(conidiadMigrationBlobKindUnsupportedBlocker(unsupported))
  }
  const offsets = receivedOffsets(transfer, await readStagedState(transfer))
  for (const blob of transfer.blobs) {
    let offset = offsets.get(conidiadMigrationBlobIdentity(blob)) ?? 0
    while (offset < blob.byteLength) {
      const bytes = await transfer.source.readChunk(
        blob,
        offset,
        Math.min(CONIDIAD_MIGRATION_BLOB_CHUNK_BYTES, blob.byteLength - offset)
      )
      if (
        bytes.length === 0 ||
        bytes.length > CONIDIAD_MIGRATION_BLOB_CHUNK_BYTES ||
        offset + bytes.length > blob.byteLength
      ) {
        throw new Error(`conidiad_migration_source_blob_changed:${blob.blobKind}`)
      }
      const request: ConidiadMigrationBlobChunkRequest = {
        migrationId: transfer.manifest.migrationId,
        manifestSha256: transfer.manifest.manifestSha256,
        blob: { ...blob },
        offset,
        bytesBase64: bytes.toString('base64')
      }
      offset = await stageChunkWithRecovery(transfer, request, offset + bytes.length)
    }
  }
  assertAllReceived(transfer, await readStagedState(transfer))
}

async function readStagedState(transfer: ConidiadMigrationBlobTransfer): Promise<StagedCatalogState> {
  const state = await transfer.destination.readState(transfer.manifest)
  if (state.state !== 'staged') {
    throw new Error('conidiad_migration_blob_catalog_not_staged')
  }
  return state
}

function receivedOffsets(
  transfer: ConidiadMigrationBlobTransfer,
  state: StagedCatalogState
): Map<string, number> {
  const wanted = new Map(transfer.blobs.map((blob) => [conidiadMigrationBlobIdentity(blob), blob]))
  const offsets = new Map<string, number>()
  for (const upload of state.blobUploads ?? []) {
    const blob = wanted.get(conidiadMigrationBlobIdentity(upload))
    // A reused key with different bytes is another capture; restaging would mix them.
    if (!blob || !sameConidiadMigrationBlob(blob, upload)) {
      throw new Error(`conidiad_migration_blob_descriptor_conflict:${upload.blobKind}`)
    }
    offsets.set(conidiadMigrationBlobIdentity(upload), upload.receivedBytes)
  }
  return offsets
}

function assertAllReceived(transfer: ConidiadMigrationBlobTransfer, state: StagedCatalogState): void {
  const received = receivedOffsets(transfer, state)
  for (const blob of transfer.blobs) {
    if (received.get(conidiadMigrationBlobIdentity(blob)) !== blob.byteLength) {
      throw new Error(`conidiad_migration_blob_transfer_incomplete:${blob.blobKind}`)
    }
  }
}

async function stageChunkWithRecovery(
  transfer: ConidiadMigrationBlobTransfer,
  request: ConidiadMigrationBlobChunkRequest,
  expectedOffset: number
): Promise<number> {
  try {
    const result = await transfer.destination.stageChunk(request)
    if (result.receivedBytes !== expectedOffset) {
      throw new Error('conidiad_migration_blob_ack_invalid')
    }
    return result.receivedBytes
  } catch (error) {
    try {
      const observed = await transfer.destination.readState(transfer.manifest)
      const received =
        observed.state === 'staged'
          ? observed.blobUploads?.find(
              (entry) =>
                conidiadMigrationBlobIdentity(entry) === conidiadMigrationBlobIdentity(request.blob)
            )?.receivedBytes
          : undefined
      if (received === expectedOffset) {
        return received
      }
    } catch {
      // Unverifiable chunks retain the original failure.
    }
    throw error
  }
}
