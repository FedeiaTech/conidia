/** Expose fenced-source checks/release through the cutover port; conversion owns terminal assessment, export and fence acquisition. */
import type { ConidiadMigrationSourceKind } from '../../../../shared/conidiad-migration/conidiad-migration-source-kind'
import type {
  ConidiadMigrationCatalogPayload,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import type { ConidiadMigrationSourceCutover } from '../../../../shared/conidiad-migration/conidiad-migration-source-cutover'
import type {
  ConidiadMigrationExportedBlob,
  ConidiadMigrationManifestExportOptions
} from '../../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-migration-manifest-export'
import type {
  ConidiadMigrationFenceResult,
  ConidiadMigrationFenceState
} from '../../../ssh/migration-source/conidiad-migration-source-fence'
import type { ConidiadMigrationTerminalVerdict } from '../../../ssh/migration-source/conidiad-migration-terminal-gate'

export type ConidiadMigrationSourceCutoverPort = {
  /** Before every stage and commit; throws unless the fenced source still matches the journal.
   * Returns the bytes of the blobs its manifest names, which that match proves are the journaled ones. */
  verifyFence: (cutover: ConidiadMigrationSourceCutover) => ConidiadMigrationExportedBlob[]
  /** Drops the fence, then the journal; only on proof the destination holds nothing. */
  releaseFence: (cutover: ConidiadMigrationSourceCutover) => Promise<void>
}

type ConidiadMigrationFenceAcquireArgs = {
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: ConidiadMigrationTerminalVerdict
  now?: () => Date
  signal?: AbortSignal
}

export type ConidiadMigrationSource = ConidiadMigrationSourceCutoverPort & {
  readonly kind: ConidiadMigrationSourceKind
  readonly journalKey: string
  collectCatalog: () => ConidiadMigrationCatalogPayload
  /** Rewrite paths before signing; export must not mutate source. */
  exportManifest: (options?: ConidiadMigrationManifestExportOptions) => ConidiadMigrationManifest
  /** Before the fence. Loss of contact is `unverifiable`, never `exited`. */
  assessTerminals: () => Promise<ConidiadMigrationTerminalVerdict>
  retireProvenExitedTerminals: (proof: ConidiadMigrationTerminalVerdict) => void
  /** Throws when the journal cannot be read: an unreadable record keeps the source fenced. */
  resolveFence: () => ConidiadMigrationFenceState
  /** Journal, then fence, then flush, then the terminal re-check under the fence. */
  acquireFence: (args: ConidiadMigrationFenceAcquireArgs) => Promise<ConidiadMigrationFenceResult>
}
