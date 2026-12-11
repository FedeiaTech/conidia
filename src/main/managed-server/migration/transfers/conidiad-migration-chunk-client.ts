import { parseConidiadMigrationSnapshotChunkResult } from '../../../../shared/conidiad-migration/conidiad-migration-scrollback'
import type {
  ConidiadMigrationSnapshotChunkRequest,
  ConidiadMigrationSnapshotChunkResult
} from '../../../../shared/conidiad-migration/conidiad-migration-scrollback'

import {
  findUnsupportedMigrationBlobKind,
  conidiadMigrationBlobKindUnsupportedBlocker,
  parseConidiadMigrationBlobChunkResult
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'

import type {
  ConidiadMigrationBlobChunkRequest,
  ConidiadMigrationBlobChunkResult
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'

import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { CatalogRequestOptions } from '../catalog/conidiad-migration-request'
import { sendSupportedMigrationRequest } from '../catalog/conidiad-migration-request'

export async function stageRemoteConidiadMigrationSnapshotChunk(
  pairingCode: string,
  request: ConidiadMigrationSnapshotChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<ConidiadMigrationSnapshotChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('conidiad_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'conidiad.migration.stageSnapshotChunk',
    request,
    options
  )
  if (!response.ok) {
    throw new Error(`conidiad_migration_snapshot_failed:${response.error.message}`)
  }
  return parseConidiadMigrationSnapshotChunkResult(response.result, request)
}

export async function stageRemoteConidiadMigrationBlobChunk(
  pairingCode: string,
  request: ConidiadMigrationBlobChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<ConidiadMigrationBlobChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('conidiad_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'conidiad.migration.stageBlobChunk',
    request,
    options,
    false,
    null,
    // Recheck every request so a downgraded destination cannot stage an unsupported blob kind.
    (capabilities) => {
      const unsupported = findUnsupportedMigrationBlobKind([request.blob], capabilities)
      if (unsupported) {
        throw new Error(conidiadMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`conidiad_migration_blob_failed:${response.error.message}`)
  }
  return parseConidiadMigrationBlobChunkResult(response.result, request)
}
