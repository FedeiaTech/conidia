import {
  conidiadMigrationAutomationRunHistoryBlob,
  withConidiadMigrationAutomationRunHistory
} from '../../../../shared/conidiad-migration/conidiad-migration-automation-run-history'
import type { ConidiadMigrationManifest } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import { readConidiadMigrationBlob } from '../blob-transfer/conidiad-migration-blob-staging'

/** The manifest signs the history's digest, so its rows import with the catalog or not at all. */
export function withStagedAutomationRunHistory(
  manifest: ConidiadMigrationManifest,
  blobRoot: string
): ConidiadMigrationManifest {
  const ref = manifest.payload.dormantState?.automationRunHistory
  if (!ref) {
    return manifest
  }
  const descriptor = conidiadMigrationAutomationRunHistoryBlob(ref)
  return withConidiadMigrationAutomationRunHistory(
    manifest,
    readConidiadMigrationBlob(manifest, blobRoot, descriptor).toString('utf8')
  )
}
