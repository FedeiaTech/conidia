import type { ConidiadMigrationManifest } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import {
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES,
  REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES
} from '../../../../shared/remote-runtime/remote-runtime-memory-limits'
import { describeOversizedConidiadMigrationPayload } from './conidiad-migration-payload-capacity'

/** The largest catalog-request params that still fit the host's sealed inbound frame. */
export const CONIDIAD_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES =
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES - REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES

/** Reject oversized manifest requests before fencing: stage/state/full abort would all exceed the sealed frame and close its socket. */
export function assertConidiadMigrationRequestFits(params: {
  manifest: ConidiadMigrationManifest
}): void {
  if (!conidiadMigrationRequestFits(params)) {
    throw new Error(
      describeOversizedConidiadMigrationPayload(
        params.manifest.payload,
        CONIDIAD_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
      )
    )
  }
}

export function conidiadMigrationRequestFits(params: { manifest: ConidiadMigrationManifest }): boolean {
  return (
    Buffer.byteLength(JSON.stringify(params), 'utf8') <= CONIDIAD_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
  )
}
