import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ConidiadMigrationManifest } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import {
  decodeConidiadMigrationSnapshotChunk,
  type ConidiadMigrationSnapshotChunkRequest,
  type ConidiadMigrationSnapshotChunkResult,
  type ConidiadMigrationSnapshotUploadState,
  type ConidiadMigrationTerminalScrollbackSnapshot
} from '../../../../shared/conidiad-migration/conidiad-migration-scrollback'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getTerminalScrollbackSnapshotPath,
  getTerminalScrollbackSnapshotRoot,
  type TerminalScrollbackSnapshotStorage
} from '../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  appendConidiadMigrationStagedChunk,
  ensureConidiadMigrationDirectory,
  inspectConidiadMigrationFinalFile,
  linkConidiadMigrationStagedFile,
  conidiadMigrationFileMatches,
  conidiadMigrationStagedFileSize,
  conidiadMigrationStagingDirectory,
  pruneConidiadMigrationStagingDirectories,
  removeConidiadMigrationStagingDirectory,
  requireStagedConidiadMigrationManifest
} from '../blob-transfer/conidiad-migration-staged-file'

/** Only the staged manifest's snapshots may receive chunks; retried ranges must match. */
export function stageConidiadMigrationSnapshotChunk(args: {
  stagedManifest: ConidiadMigrationManifest | null
  storage: TerminalScrollbackSnapshotStorage
  request: ConidiadMigrationSnapshotChunkRequest
}): ConidiadMigrationSnapshotChunkResult {
  const manifest = requireStagedConidiadMigrationManifest(
    args.stagedManifest,
    args.request,
    'conidiad_migration_snapshot_catalog_not_staged'
  )
  const descriptor = requireDescriptor(manifest, args.request.ref)
  const bytes = decodeConidiadMigrationSnapshotChunk(args.request.bytesBase64)
  ensureConidiadMigrationDirectory(stagingDirectory(args.storage, manifest))
  const acknowledgedOffset = appendConidiadMigrationStagedChunk({
    channel: 'snapshot',
    path: stagedSnapshotPath(args.storage, manifest, descriptor),
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    ref: args.request.ref,
    acknowledgedOffset
  }
}

export function inspectConidiadMigrationSnapshotUploads(
  manifest: ConidiadMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): ConidiadMigrationSnapshotUploadState[] | undefined {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  if (snapshots.length === 0) {
    return undefined
  }
  return snapshots.map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectFinalSnapshot(storage, descriptor) === 'matching'
        ? descriptor.byteLength
        : conidiadMigrationStagedFileSize(
            stagedSnapshotPath(storage, manifest, descriptor),
            descriptor.byteLength
          )
  }))
}

export function assertConidiadMigrationSnapshotsReady(
  manifest: ConidiadMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  for (const upload of inspectConidiadMigrationSnapshotUploads(manifest, storage) ?? []) {
    const finalStatus = inspectFinalSnapshot(storage, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`conidiad_migration_snapshot_destination_conflict:${upload.ref}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`conidiad_migration_snapshot_incomplete:${upload.ref}`)
    }
    const path =
      finalStatus === 'matching'
        ? getTerminalScrollbackSnapshotPath(upload.ref, storage)
        : stagedSnapshotPath(storage, manifest, upload)
    if (!path || !conidiadMigrationFileMatches(path, upload)) {
      throw new Error(`conidiad_migration_snapshot_digest_mismatch:${upload.ref}`)
    }
  }
}

export function commitConidiadMigrationSnapshots(
  manifest: ConidiadMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  assertConidiadMigrationSnapshotsReady(manifest, storage)
  const root = getTerminalScrollbackSnapshotRoot(storage)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  for (const descriptor of snapshots) {
    const finalPath = getTerminalScrollbackSnapshotPath(descriptor.ref, storage)
    if (!finalPath) {
      throw new Error('conidiad_migration_snapshot_ref_invalid')
    }
    linkConidiadMigrationStagedFile({
      stagedPath: stagedSnapshotPath(storage, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `conidiad_migration_snapshot_destination_conflict:${descriptor.ref}`
    })
  }
  syncDirectoryDurablySync(root)
  removeConidiadMigrationStagingDirectory(root, manifest)
}

export function abortConidiadMigrationSnapshots(
  manifest: ConidiadMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  removeConidiadMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

export function pruneConidiadMigrationSnapshotStaging(
  stagedManifests: readonly ConidiadMigrationManifest[],
  storage: TerminalScrollbackSnapshotStorage
): void {
  pruneConidiadMigrationStagingDirectories(getTerminalScrollbackSnapshotRoot(storage), stagedManifests)
}

function requireDescriptor(
  manifest: ConidiadMigrationManifest,
  ref: string
): ConidiadMigrationTerminalScrollbackSnapshot {
  const descriptor = manifest.payload.dormantState?.terminalScrollbackSnapshots?.find(
    (entry) => entry.ref === ref
  )
  if (!descriptor) {
    throw new Error('conidiad_migration_snapshot_unknown')
  }
  return descriptor
}

function inspectFinalSnapshot(
  storage: TerminalScrollbackSnapshotStorage,
  descriptor: ConidiadMigrationTerminalScrollbackSnapshot
): 'absent' | 'matching' | 'conflict' {
  return inspectConidiadMigrationFinalFile(
    getTerminalScrollbackSnapshotPath(descriptor.ref, storage),
    descriptor
  )
}

function stagingDirectory(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: ConidiadMigrationManifest
): string {
  return conidiadMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

function stagedSnapshotPath(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: ConidiadMigrationManifest,
  descriptor: ConidiadMigrationTerminalScrollbackSnapshot
): string {
  return join(stagingDirectory(storage, manifest), `${descriptor.ref}.${descriptor.sha256}.part`)
}
