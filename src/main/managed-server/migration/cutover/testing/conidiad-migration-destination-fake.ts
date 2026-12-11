import { vi, type Mock } from 'vitest'
import type {
  ConidiadMigrationCatalogState,
  ConidiadMigrationManifest
} from '../../../../../shared/conidiad-migration/conidiad-migration-manifest'
import { parseConidiadMigrationManifest } from '../../../../../shared/conidiad-migration/conidiad-migration-manifest-validation'
import { advertisedConidiadMigrationDestinationCapabilities } from '../../../../conidiad/migration/conidiad-migration-destination-capabilities'
import { assertConidiadMigrationManifestDigest } from '../../../../conidiad/migration/conidiad-migration-manifest-digest'
import type { Store } from '../../../../persistence/loading-store/store'
import type { ConidiadMigrationDestinationCatalog } from '../conidiad-migration-cutover-coordinator'

type Catalog = ConidiadMigrationDestinationCatalog

export type FakeConidiadMigrationDestination = { commits: number } & {
  [Method in keyof Catalog]: Mock<Catalog[Method]>
}

/** Model idempotent stage and receipt-keyed commit with separate catalog state for each migration, including later deltas. */
export function fakeConidiadMigrationDestination(): FakeConidiadMigrationDestination {
  const states = new Map<string, 'absent' | 'staged' | 'committed'>()
  const stateOf = (manifest: Pick<ConidiadMigrationManifest, 'migrationId'>) =>
    states.get(manifest.migrationId) ?? 'absent'
  const view = (manifest: ConidiadMigrationManifest): ConidiadMigrationCatalogState => {
    const state = stateOf(manifest)
    const base = { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 }
    if (state === 'committed') {
      return {
        ...base,
        state,
        receipt: {
          version: 1,
          migrationId: manifest.migrationId,
          manifestSha256: manifest.manifestSha256,
          source: manifest.source,
          importedAt: '2026-10-01T00:00:00.000Z',
          repositoryIds: [],
          projectGroupIds: [],
          folderWorkspaceIds: []
        }
      }
    }
    return state === 'staged'
      ? { ...base, state, stagedAt: '2026-10-01T00:00:00.000Z', snapshotUploads: [] }
      : { ...base, state }
  }
  const destination: FakeConidiadMigrationDestination = {
    commits: 0,
    readState: vi.fn<Catalog['readState']>(async (manifest: ConidiadMigrationManifest) =>
      view(manifest)
    ),
    stage: vi.fn<Catalog['stage']>(async (manifest: ConidiadMigrationManifest) => {
      if (stateOf(manifest) === 'absent') {
        states.set(manifest.migrationId, 'staged')
      }
      return view(manifest)
    }),
    commit: vi.fn<Catalog['commit']>(async (manifest: ConidiadMigrationManifest) => {
      if (stateOf(manifest) === 'staged') {
        states.set(manifest.migrationId, 'committed')
        destination.commits += 1
      }
      return view(manifest)
    }),
    abort: vi.fn<Catalog['abort']>(async (manifest: ConidiadMigrationManifest) => {
      const aborted = stateOf(manifest) === 'staged'
      if (aborted) {
        states.set(manifest.migrationId, 'absent')
      }
      return { ...view(manifest), aborted, ...(aborted ? {} : { durableAbsent: true as const }) }
    }),
    abortByReference: vi.fn<Catalog['abortByReference']>(async (manifest) => {
      const identity = {
        migrationId: manifest.migrationId,
        manifestSha256: manifest.manifestSha256
      }
      if (stateOf(manifest) === 'committed') {
        return { ...identity, state: 'committed', aborted: false }
      }
      const aborted = stateOf(manifest) === 'staged'
      states.delete(manifest.migrationId)
      return { ...identity, state: 'absent', aborted, durableAbsent: true }
    }),
    stageChunk: vi.fn<Catalog['stageChunk']>(),
    readCapabilities: vi.fn<Catalog['readCapabilities']>(async () => []),
    stageBlobChunk: vi.fn<Catalog['stageBlobChunk']>()
  }
  return destination
}

/** A host server's real import, behind manifests sent as the RPC handler receives them. */
export function storeBackedConidiadMigrationDestination(server: Store): Catalog {
  const sent = (manifest: ConidiadMigrationManifest): ConidiadMigrationManifest => {
    const raw = JSON.parse(JSON.stringify(manifest))
    assertConidiadMigrationManifestDigest(raw)
    return parseConidiadMigrationManifest(raw)
  }
  return {
    readState: async (manifest) => server.getConidiadMigrationCatalogState(sent(manifest)),
    stage: async (manifest) => server.stageConidiadMigrationCatalog(sent(manifest)),
    commit: async (manifest) => server.commitStagedConidiadMigrationCatalog(sent(manifest)),
    abort: async (manifest) => {
      const result = server.abortStagedConidiadMigrationCatalog(sent(manifest))
      return result.aborted ? result : { ...result, durableAbsent: true as const }
    },
    abortByReference: async (reference) =>
      server.abortStagedConidiadMigrationCatalogByReference(reference),
    stageChunk: async (request) => server.stageConidiadMigrationSnapshotChunk(request),
    readCapabilities: async () => advertisedConidiadMigrationDestinationCapabilities(),
    stageBlobChunk: async (request) => server.stageConidiadMigrationBlobChunk(request)
  }
}
