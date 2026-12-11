import type { z } from 'zod'
import {
  ConidiadMigrationCatalogParams,
  ConidiadMigrationCatalogReferenceParams,
  ConidiadMigrationCommitCatalogParams
} from '../../../../../shared/rpc-contract/host-management/conidiad-migration-params'
import { parseConidiadMigrationManifest } from '../../../../../shared/conidiad-migration/conidiad-migration-manifest-validation'
import { ConidiadMigrationSnapshotChunkRequestSchema } from '../../../../../shared/conidiad-migration/conidiad-migration-scrollback'
import { ConidiadMigrationBlobChunkRequestSchema } from '../../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import { assertConidiadMigrationManifestDigest } from '../../../../conidiad/migration/conidiad-migration-manifest-digest'
import { assertConidiadMigrationSourceServedHere } from '../../../../conidiad/migration/conidiad-migration-wsl-destination'
import { defineMethod, type RpcContext } from '../../core'

export const CONIDIAD_MIGRATION_METHODS = [
  defineMethod({
    name: 'conidiad.migration.stageCatalog',
    permission: 'host-admin',
    params: ConidiadMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageConidiadMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'conidiad.migration.commitCatalog',
    permission: 'host-admin',
    params: ConidiadMigrationCommitCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.commitStagedConidiadMigrationCatalog(migrationManifest(params), {
        signal: context.signal,
        ...(params.expectedBlobs ? { expectedBlobs: params.expectedBlobs } : {})
      })
    }
  }),
  defineMethod({
    name: 'conidiad.migration.stageSnapshotChunk',
    permission: 'host-admin',
    params: ConidiadMigrationSnapshotChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageConidiadMigrationSnapshotChunk(params)
    }
  }),
  // A separate method, not a field on stageSnapshotChunk: an older host would strip the field and
  // stage the bytes as a snapshot.
  defineMethod({
    name: 'conidiad.migration.stageBlobChunk',
    permission: 'host-admin',
    params: ConidiadMigrationBlobChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageConidiadMigrationBlobChunk(params)
    }
  }),
  defineMethod({
    name: 'conidiad.migration.abortCatalog',
    permission: 'host-admin',
    params: ConidiadMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedConidiadMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  // Why a reference: a source fenced on a manifest no request can carry must still be releasable.
  defineMethod({
    name: 'conidiad.migration.abortCatalogByReference',
    permission: 'host-admin',
    params: ConidiadMigrationCatalogReferenceParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedConidiadMigrationCatalogByReference(params, {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'conidiad.migration.catalogState',
    permission: 'host-admin',
    params: ConidiadMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.getConidiadMigrationCatalogState(migrationManifest(params))
    }
  })
]

function migrationManifest(params: z.infer<typeof ConidiadMigrationCatalogParams>) {
  const manifest = parseConidiadMigrationManifest(params.manifest)
  // Raw, not parsed: parsing drops fields this host predates, which a newer client signed.
  assertConidiadMigrationManifestDigest(params.manifest)
  assertConidiadMigrationSourceServedHere(manifest.source)
  return manifest
}

function requireMigrationRuntimeClient(context: RpcContext): void {
  if (context.clientKind !== 'runtime' || !context.pairedDeviceId) {
    throw new Error('conidiad_migration_runtime_client_required')
  }
}
