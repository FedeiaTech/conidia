/** Finished automation runs travel as one blob; the signed manifest carries only its digest, so run
 * history never bounds the manifest. Format changes require a new capability. */
import type { AutomationRun } from '../automations/history/automation-run'
import type { ConidiadMigrationBlobDescriptor } from './conidiad-migration-blob-transfer'
import {
  serializeConidiadMigrationValue,
  type ConidiadMigrationAutomationRunHistoryRef,
  type ConidiadMigrationManifest
} from './conidiad-migration-manifest'
import { parseConidiadMigrationCatalogPayload } from './conidiad-migration-manifest-validation'
import { requiredRecord } from './conidiad-migration-dormant-value-validation'

const CONIDIAD_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION = 1

/** Canonical, so a re-export of an unchanged source reproduces the journaled digest. */
export function serializeConidiadMigrationAutomationRunHistory(
  runs: readonly AutomationRun[]
): string {
  return serializeConidiadMigrationValue({
    version: CONIDIAD_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION,
    runs
  })
}

export function conidiadMigrationAutomationRunHistoryBlob(
  ref: ConidiadMigrationAutomationRunHistoryRef
): ConidiadMigrationBlobDescriptor {
  return { blobKind: 'automation-run-history', key: 'migration', ...ref }
}

/** Blobs the manifest itself names; its commit is refused until they are staged. */
export function conidiadMigrationManifestBlobs(
  manifest: Pick<ConidiadMigrationManifest, 'payload'>
): ConidiadMigrationBlobDescriptor[] {
  const ref = manifest.payload.dormantState?.automationRunHistory
  return ref ? [conidiadMigrationAutomationRunHistoryBlob(ref)] : []
}

/** The manifest with its runs inline, validated against its own catalog as inline runs would be. */
export function withConidiadMigrationAutomationRunHistory<
  T extends Pick<ConidiadMigrationManifest, 'payload'>
>(manifest: T, text: string): T {
  let document: unknown
  try {
    document = JSON.parse(text)
  } catch {
    throw new Error('conidiad_migration_automation_run_history_invalid')
  }
  const record = requiredRecord(document, 'conidiad_migration_automation_run_history_invalid')
  if (record.version !== CONIDIAD_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION) {
    throw new Error('conidiad_migration_automation_run_history_version_unsupported')
  }
  const { automationRunHistory: _ref, ...dormantState } = manifest.payload.dormantState ?? {}
  return {
    ...manifest,
    payload: parseConidiadMigrationCatalogPayload({
      ...manifest.payload,
      dormantState: { ...dormantState, automationRuns: record.runs }
    })
  }
}
