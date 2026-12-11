import type { ConidiadMigrationStagedCatalog } from './conidiad-migration-manifest'
import {
  CONIDIAD_MIGRATION_MANIFEST_VERSION,
  parseConidiadMigrationManifest
} from './conidiad-migration-manifest-validation'
import { isRecord } from './conidiad-migration-manifest-fields'

export const MAX_CONIDIAD_MIGRATION_STAGED_CATALOGS = 4

export function normalizeConidiadMigrationStagedCatalogs(
  value: unknown
): ConidiadMigrationStagedCatalog[] {
  if (!Array.isArray(value)) {
    return []
  }
  const staged: ConidiadMigrationStagedCatalog[] = []
  const seen = new Set<string>()
  for (let index = value.length - 1; index >= 0; index--) {
    try {
      const entry = parseStagedCatalog(value[index])
      if (!seen.has(entry.manifest.migrationId)) {
        seen.add(entry.manifest.migrationId)
        staged.push(entry)
        if (staged.length === MAX_CONIDIAD_MIGRATION_STAGED_CATALOGS) {
          break
        }
      }
    } catch {
      // Invalid staging cannot prove fencing; drop it fail-closed.
    }
  }
  // Keep the migration journal runnable in the documented Node 18 rollback slot.
  return staged.reduceRight<ConidiadMigrationStagedCatalog[]>((reversed, entry) => {
    reversed.push(entry)
    return reversed
  }, [])
}

function parseStagedCatalog(value: unknown): ConidiadMigrationStagedCatalog {
  if (!isRecord(value) || value.version !== CONIDIAD_MIGRATION_MANIFEST_VERSION) {
    throw new Error('conidiad_migration_staged_catalog_invalid')
  }
  const stagedAt = typeof value.stagedAt === 'string' ? value.stagedAt : ''
  if (!Number.isFinite(Date.parse(stagedAt))) {
    throw new Error('conidiad_migration_staged_at_invalid')
  }
  return {
    version: CONIDIAD_MIGRATION_MANIFEST_VERSION,
    manifest: parseConidiadMigrationManifest(value.manifest),
    stagedAt
  }
}
