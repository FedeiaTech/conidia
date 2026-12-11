import { createHash } from 'node:crypto'
import {
  conidiadMigrationManifestHashInput,
  serializeConidiadMigrationValue,
  type ConidiadMigrationManifest
} from '../../../shared/conidiad-migration/conidiad-migration-manifest'

export function computeConidiadMigrationManifestSha256(
  manifest: Omit<ConidiadMigrationManifest, 'manifestSha256'>
): string {
  return createHash('sha256').update(conidiadMigrationManifestHashInput(manifest)).digest('hex')
}

/** Hash the received manifest: unknown fields from newer peers are part of its signature. */
export function assertConidiadMigrationManifestDigest(manifest: unknown): void {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error('conidiad_migration_manifest_invalid')
  }
  const unsigned = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => key !== 'manifestSha256')
  )
  const digest = createHash('sha256').update(serializeConidiadMigrationValue(unsigned)).digest('hex')
  if (!('manifestSha256' in manifest) || digest !== manifest.manifestSha256) {
    throw new Error('conidiad_migration_manifest_digest_mismatch')
  }
}
