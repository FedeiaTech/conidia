import { createHash, randomUUID } from 'node:crypto'

import {
  CONIDIAD_MIGRATION_MANIFEST_VERSION,
  parseConidiadMigrationManifest
} from '../../../../../shared/conidiad-migration/conidiad-migration-manifest-validation'

import type {
  ConidiadMigrationCatalogPayload,
  ConidiadMigrationManifest
} from '../../../../../shared/conidiad-migration/conidiad-migration-manifest'

import {
  CONIDIAD_MIGRATION_BLOB_KIND_CONTRACTS,
  type ConidiadMigrationBlobDescriptor
} from '../../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'

import {
  conidiadMigrationAutomationRunHistoryBlob,
  serializeConidiadMigrationAutomationRunHistory,
  withConidiadMigrationAutomationRunHistory
} from '../../../../../shared/conidiad-migration/conidiad-migration-automation-run-history'

import type { SshTarget } from '../../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../loading-store/store'
import { collectConidiadMigrationSourceCatalog } from './conidiad-source-catalog'
import { computeConidiadMigrationManifestSha256 } from '../../../../conidiad/migration/conidiad-migration-manifest-digest'
import {
  IDENTITY_CONIDIAD_MIGRATION_PATH_REWRITER,
  rewriteConidiadMigrationPayloadPaths,
  type ConidiadMigrationPathRewriter
} from '../../path-rewrite/conidiad-migration-path-rewrite'

import {
  CONIDIAD_MIGRATION_MANIFEST_TOO_LARGE,
  describeOversizedConidiadMigrationPayload,
  formatKib
} from '../../../../managed-server/migration/catalog/conidiad-migration-payload-capacity'

import { hasDormantState } from '../dormancy/conidiad-migration-dormant-state'

export type ConidiadMigrationExportStore = Pick<
  Store,
  | 'collectConidiadMigrationSourceDormantState'
  | 'getFolderWorkspaces'
  | 'getProjectGroups'
  | 'getRepos'
> & {
  /** Groups the server's record wins for: still read for row ownership, never exported. */
  serverOwnedProjectGroupIds?: ReadonlySet<string>
}

export type ConidiadMigrationManifestExportOptions = {
  migrationId?: string
  now?: () => Date
  destinationEnvironmentId?: string
  onlyCatalog?: ConidiadMigrationCatalogIds
  /** Maps source paths to destination paths before signing; identity for an SSH host. */
  rewrite?: ConidiadMigrationPathRewriter
  /** Re-export a journal written before run history moved out of the manifest, as it was signed. */
  inlineAutomationRuns?: boolean
}

export type ConidiadMigrationExportedBlob = {
  descriptor: ConidiadMigrationBlobDescriptor
  bytes: Buffer
}

export type ConidiadMigrationManifestExport = {
  manifest: ConidiadMigrationManifest
  /** The bytes of every blob the manifest names. */
  blobs: ConidiadMigrationExportedBlob[]
}

export function createConidiadMigrationManifest(
  store: ConidiadMigrationExportStore,
  target: SshTarget,
  options: ConidiadMigrationManifestExportOptions = {}
): ConidiadMigrationManifest {
  return exportConidiadMigrationManifest(store, target, options).manifest
}

export function exportConidiadMigrationManifest(
  store: ConidiadMigrationExportStore,
  target: SshTarget,
  options: ConidiadMigrationManifestExportOptions = {}
): ConidiadMigrationManifestExport {
  const rewrite = options.rewrite ?? IDENTITY_CONIDIAD_MIGRATION_PATH_REWRITER
  const collected = restrictCatalog(
    collectConidiadMigrationSourceCatalog(store, target),
    options.onlyCatalog
  )
  const serverOwned = store.serverOwnedProjectGroupIds
  const sourcePayload = serverOwned
    ? {
        ...collected,
        projectGroups: collected.projectGroups.filter((group) => !serverOwned.has(group.id))
      }
    : collected
  const source = {
    sshTargetId: target.id,
    sshTargetGeneration: target.generation ?? null,
    targetLabel: target.label
  }
  const dormantState = store.collectConidiadMigrationSourceDormantState(
    source,
    sourcePayload,
    options.destinationEnvironmentId
  )
  // Select dormant state using source identities before rewriting destination paths.
  const rewritten = rewriteConidiadMigrationPayloadPaths(
    { ...sourcePayload, ...(hasDormantState(dormantState) ? { dormantState } : {}) },
    rewrite
  )
  const { payload, runHistory } = options.inlineAutomationRuns
    ? { payload: rewritten, runHistory: null }
    : moveAutomationRunsToBlob(rewritten)
  const unsigned = {
    version: CONIDIAD_MIGRATION_MANIFEST_VERSION,
    migrationId: options.migrationId ?? randomUUID(),
    createdAt: (options.now ?? (() => new Date()))().toISOString(),
    source,
    payload,
    ...(options.destinationEnvironmentId
      ? { destinationEnvironmentId: options.destinationEnvironmentId }
      : {})
  }
  try {
    // Sign what the journal and the host read back: the parsed form (the parser keeps only the fields
    // it knows) of the JSON (a value with toJSON serializes differently), never the live objects.
    const { manifestSha256: _unsigned, ...normalized } = parseConidiadMigrationManifest({
      ...JSON.parse(JSON.stringify(unsigned)),
      manifestSha256: UNSIGNED_DIGEST
    })
    if (runHistory) {
      // Refuse here what the destination's commit would refuse, while nothing is fenced.
      withConidiadMigrationAutomationRunHistory(normalized, runHistory.bytes.toString('utf8'))
    }
    return {
      manifest: { ...normalized, manifestSha256: computeConidiadMigrationManifestSha256(normalized) },
      blobs: runHistory ? [runHistory] : []
    }
  } catch (error) {
    if (error instanceof Error && error.message === CONIDIAD_MIGRATION_MANIFEST_TOO_LARGE) {
      throw new Error(describeOversizedConidiadMigrationPayload(payload))
    }
    throw error
  }
}

/** Run history scales with every run ever kept, so it travels beside the manifest, never in it. */
function moveAutomationRunsToBlob(payload: ConidiadMigrationCatalogPayload): {
  payload: ConidiadMigrationCatalogPayload
  runHistory: ConidiadMigrationExportedBlob | null
} {
  if (!payload.dormantState?.automationRuns?.length) {
    return { payload, runHistory: null }
  }
  const { automationRuns, ...dormantState } = payload.dormantState
  // The JSON round trip matches what the manifest's own normalization keeps.
  const bytes = Buffer.from(
    serializeConidiadMigrationAutomationRunHistory(JSON.parse(JSON.stringify(automationRuns))),
    'utf8'
  )
  const maxBytes = CONIDIAD_MIGRATION_BLOB_KIND_CONTRACTS['automation-run-history'].maxBytes
  if (bytes.length > maxBytes) {
    throw new Error(
      `This SSH host's automation run history is too large to move to its Conidia server ` +
        `(${formatKib(bytes.length)}, limit ${formatKib(maxBytes)}). Delete automations you no ` +
        `longer need from this host's projects; their run history goes with them. Then reconnect. ` +
        `(conidiad_migration_automation_run_history_too_large)`
    )
  }
  const ref = { sha256: createHash('sha256').update(bytes).digest('hex'), byteLength: bytes.length }
  return {
    payload: {
      ...payload,
      dormantState: { ...dormantState, automationRunHistory: ref }
    },
    runHistory: { descriptor: conidiadMigrationAutomationRunHistoryBlob(ref), bytes }
  }
}

const UNSIGNED_DIGEST = '0'.repeat(64)

export type ConidiadMigrationCatalogIds = {
  repositoryIds: ReadonlySet<string>
  folderWorkspaceIds: ReadonlySet<string>
  projectGroupIds: ReadonlySet<string>
}

export function conidiadMigrationCatalogIds(
  payloads: readonly ConidiadMigrationCatalogPayload[]
): ConidiadMigrationCatalogIds {
  return {
    repositoryIds: new Set(payloads.flatMap((p) => p.repositories.map((row) => row.id))),
    folderWorkspaceIds: new Set(payloads.flatMap((p) => p.folderWorkspaces.map((row) => row.id))),
    projectGroupIds: new Set(payloads.flatMap((p) => p.projectGroups.map((row) => row.id)))
  }
}

function restrictCatalog(
  payload: ConidiadMigrationCatalogPayload,
  ids: ConidiadMigrationCatalogIds | undefined
): ConidiadMigrationCatalogPayload {
  if (!ids) {
    return payload
  }
  return {
    repositories: payload.repositories.filter((row) => ids.repositoryIds.has(row.id)),
    folderWorkspaces: payload.folderWorkspaces.filter((row) => ids.folderWorkspaceIds.has(row.id)),
    projectGroups: payload.projectGroups.filter((row) => ids.projectGroupIds.has(row.id))
  }
}
