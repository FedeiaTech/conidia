import { parseConidiadMigrationCatalogReferenceAbortResult } from '../../../../shared/conidiad-migration/conidiad-migration-catalog-state'
import type {
  ConidiadMigrationCatalogReference,
  ConidiadMigrationCatalogReferenceAbortResult
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import { CONIDIAD_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY } from '../../../../shared/remote-runtime/protocol/conidiad-runtime-capabilities'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { RuntimeRpcResponse } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import {
  CONIDIAD_MIGRATION_DESTINATION_UNSUPPORTED,
  sendSupportedMigrationRequest,
  type CatalogRequestOptions
} from './conidiad-migration-request'

/** Unlike migration-unsupported, this refusal cannot prove no earlier stage exists. */
export const CONIDIAD_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED =
  'conidiad_migration_destination_abort_by_reference_unsupported:Update Conidia on this host to cancel this move.'

/** Abort by manifest identity when the full request cannot fit the sealed frame. */
export async function abortRemoteConidiadMigrationCatalogByReference(
  pairingCode: string,
  manifest: ConidiadMigrationCatalogReference,
  options: CatalogRequestOptions = {}
): Promise<ConidiadMigrationCatalogReferenceAbortResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('conidiad_migration_pairing_code_invalid')
  }
  let supportsReference = false
  let response: RuntimeRpcResponse<unknown>
  try {
    response = await sendSupportedMigrationRequest(
      pairing,
      'conidiad.migration.abortCatalogByReference',
      { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 },
      options,
      false,
      null,
      (capabilities) => {
        supportsReference = capabilities.includes(
          CONIDIAD_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY
        )
        if (!supportsReference) {
          throw new Error(CONIDIAD_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
        }
      }
    )
  } catch (error) {
    // A missing method on a host that advertised it proves nothing about what it staged.
    if (
      supportsReference &&
      error instanceof Error &&
      error.message === CONIDIAD_MIGRATION_DESTINATION_UNSUPPORTED
    ) {
      throw new Error(CONIDIAD_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
    }
    throw error
  }
  if (!response.ok) {
    throw new Error(`conidiad_migration_abort_failed:${response.error.message}`)
  }
  return parseConidiadMigrationCatalogReferenceAbortResult(response.result, manifest)
}
