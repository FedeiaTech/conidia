// The manifest omits blobs; descriptor filenames make staged uploads resumable after restart.
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  CONIDIAD_MIGRATION_BLOB_KINDS,
  assertConidiadMigrationBlobSet,
  decodeConidiadMigrationBlobChunk,
  conidiadMigrationBlobIdentity,
  parseConidiadMigrationBlobDescriptor,
  sameConidiadMigrationBlob,
  type ConidiadMigrationBlobChunkRequest,
  type ConidiadMigrationBlobChunkResult,
  type ConidiadMigrationBlobDescriptor,
  type ConidiadMigrationBlobKind,
  type ConidiadMigrationBlobUploadState
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type { ConidiadMigrationManifest } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  appendConidiadMigrationStagedChunk,
  ensureConidiadMigrationDirectory,
  inspectConidiadMigrationFinalFile,
  linkConidiadMigrationStagedFile,
  conidiadMigrationFileMatches,
  conidiadMigrationStagedFileSize,
  conidiadMigrationStagingDirectory,
  conidiadMigrationStagingKey,
  pruneConidiadMigrationKeyedDirectories,
  pruneConidiadMigrationStagingDirectories,
  removeConidiadMigrationStagingDirectory,
  requireStagedConidiadMigrationManifest,
  type ConidiadMigrationRequestIdentity
} from './conidiad-migration-staged-file'

const RECEIVED_DIRECTORY = 'received'
const STAGED_BLOB_NAME = /^([^.]+)\.([a-f0-9]{64})\.([1-9][0-9]*)\.part$/

type ConidiadMigrationBlobName = Pick<ConidiadMigrationBlobDescriptor, 'blobKind' | 'key'>

type ReceivedBlobPathResolver = (
  root: string,
  manifest: ConidiadMigrationRequestIdentity,
  descriptor: ConidiadMigrationBlobName
) => string

const receivedDirectoryPath: ReceivedBlobPathResolver = (root, manifest, descriptor) =>
  join(receivedBlobsDirectory(root, manifest), descriptor.blobKind, descriptor.key)

const RECEIVED_BLOB_DESTINATIONS: Record<ConidiadMigrationBlobKind, ReceivedBlobPathResolver> = {
  'terminal-restore-hints': receivedDirectoryPath,
  'shell-history': receivedDirectoryPath,
  'agent-session-records': receivedDirectoryPath,
  'terminal-history': receivedDirectoryPath,
  'automation-run-history': receivedDirectoryPath
}

export function getConidiadMigrationReceivedBlobPath(
  root: string,
  manifest: ConidiadMigrationRequestIdentity,
  descriptor: ConidiadMigrationBlobName
): string {
  return RECEIVED_BLOB_DESTINATIONS[descriptor.blobKind](root, manifest, descriptor)
}

export function listConidiadMigrationReceivedBlobNames(
  root: string,
  manifest: ConidiadMigrationRequestIdentity,
  blobKind: ConidiadMigrationBlobKind
): string[] {
  return readDirectory(join(receivedBlobsDirectory(root, manifest), blobKind))
}

export type ConidiadMigrationBlobChunkStaging = {
  stagedManifest: ConidiadMigrationManifest | null
  root: string
  request: ConidiadMigrationBlobChunkRequest
}

export function stageConidiadMigrationBlobChunk(
  args: ConidiadMigrationBlobChunkStaging
): ConidiadMigrationBlobChunkResult {
  const manifest = requireStagedConidiadMigrationManifest(
    args.stagedManifest,
    args.request,
    'conidiad_migration_blob_catalog_not_staged'
  )
  const descriptor = parseConidiadMigrationBlobDescriptor(args.request.blob)
  const bytes = decodeConidiadMigrationBlobChunk(args.request.bytesBase64)
  const staged = stagedBlobDescriptors(args.root, manifest)
  const existing = staged.find(
    (entry) => conidiadMigrationBlobIdentity(entry) === conidiadMigrationBlobIdentity(descriptor)
  )
  if (existing && !sameConidiadMigrationBlob(existing, descriptor)) {
    // Replacing staged bytes requires abort and restage.
    throw new Error(`conidiad_migration_blob_descriptor_conflict:${descriptor.blobKind}`)
  }
  if (!existing) {
    assertConidiadMigrationBlobSet([...staged, descriptor])
  }
  const path = stagedBlobPath(args.root, manifest, descriptor)
  ensureConidiadMigrationDirectory(dirname(path))
  const receivedBytes = appendConidiadMigrationStagedChunk({
    channel: 'blob',
    path,
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    blobKind: descriptor.blobKind,
    key: descriptor.key,
    receivedBytes
  }
}

export function inspectConidiadMigrationBlobUploads(
  manifest: ConidiadMigrationManifest,
  root: string
): ConidiadMigrationBlobUploadState[] | undefined {
  const uploads = stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectReceivedBlob(root, manifest, descriptor) === 'matching'
        ? descriptor.byteLength
        : conidiadMigrationStagedFileSize(
            stagedBlobPath(root, manifest, descriptor),
            descriptor.byteLength
          )
  }))
  return uploads.length > 0 ? uploads : undefined
}

export function assertConidiadMigrationBlobsReady(
  manifest: ConidiadMigrationManifest,
  root: string
): void {
  for (const upload of inspectConidiadMigrationBlobUploads(manifest, root) ?? []) {
    const label = `${upload.blobKind}:${upload.key}`
    const finalStatus = inspectReceivedBlob(root, manifest, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`conidiad_migration_blob_destination_conflict:${label}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`conidiad_migration_blob_incomplete:${label}`)
    }
    if (
      finalStatus !== 'matching' &&
      !conidiadMigrationFileMatches(stagedBlobPath(root, manifest, upload), upload)
    ) {
      throw new Error(`conidiad_migration_blob_digest_mismatch:${label}`)
    }
  }
}

/** Verified staged files; call after assertConidiadMigrationBlobsReady in the same synchronous turn. */
export function stagedConidiadMigrationBlobFiles(
  manifest: ConidiadMigrationManifest,
  root: string
): { descriptor: ConidiadMigrationBlobDescriptor; path: string }[] {
  return stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    descriptor,
    path: stagedBlobPath(root, manifest, descriptor)
  }))
}

/** A blob's verified bytes, staged or already moved to received by an earlier commit attempt. */
export function readConidiadMigrationBlob(
  manifest: ConidiadMigrationManifest,
  root: string,
  descriptor: ConidiadMigrationBlobDescriptor
): Buffer {
  for (const path of [
    stagedBlobPath(root, manifest, descriptor),
    getConidiadMigrationReceivedBlobPath(root, manifest, descriptor)
  ]) {
    if (conidiadMigrationFileMatches(path, descriptor)) {
      return readFileSync(path)
    }
  }
  throw new Error(`conidiad_migration_blob_incomplete:${descriptor.blobKind}:${descriptor.key}`)
}

/** Reject missing or extra blobs, including leftovers from another capture. */
export function assertConidiadMigrationBlobSetMatches(
  manifest: ConidiadMigrationManifest,
  root: string,
  expected: readonly ConidiadMigrationBlobDescriptor[]
): void {
  assertConidiadMigrationBlobSet(expected)
  const wanted = new Map(expected.map((entry) => [conidiadMigrationBlobIdentity(entry), entry]))
  const staged = stagedBlobDescriptors(root, manifest)
  const stagedIds = new Set(staged.map(conidiadMigrationBlobIdentity))
  for (const descriptor of staged) {
    const match = wanted.get(conidiadMigrationBlobIdentity(descriptor))
    if (!match || !sameConidiadMigrationBlob(match, descriptor)) {
      throw blobSetMismatch(descriptor)
    }
  }
  for (const identity of receivedBlobIdentities(root, manifest)) {
    if (!wanted.has(identity)) {
      throw new Error('conidiad_migration_blob_set_mismatch')
    }
  }
  for (const descriptor of expected) {
    // Previous commit attempts may have moved these bytes to received.
    if (
      !stagedIds.has(conidiadMigrationBlobIdentity(descriptor)) &&
      inspectReceivedBlob(root, manifest, descriptor) !== 'matching'
    ) {
      throw blobSetMismatch(descriptor)
    }
  }
}

/** Call assertConidiadMigrationBlobsReady in the same synchronous turn so no chunk can change verified bytes. */
export function commitConidiadMigrationBlobs(manifest: ConidiadMigrationManifest, root: string): void {
  const directories = new Set<string>()
  for (const descriptor of stagedBlobDescriptors(root, manifest)) {
    const finalPath = getConidiadMigrationReceivedBlobPath(root, manifest, descriptor)
    ensureConidiadMigrationDirectory(dirname(finalPath))
    linkConidiadMigrationStagedFile({
      stagedPath: stagedBlobPath(root, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `conidiad_migration_blob_destination_conflict:${descriptor.blobKind}:${descriptor.key}`
    })
    directories.add(dirname(finalPath))
  }
  for (const directory of directories) {
    syncDirectoryDurablySync(directory)
  }
  removeConidiadMigrationStagingDirectory(root, manifest)
}

/** Also remove blobs moved by a commit that never landed. */
export function abortConidiadMigrationBlobs(manifest: ConidiadMigrationManifest, root: string): void {
  removeConidiadMigrationStagingDirectory(root, manifest)
  rmSync(receivedBlobsDirectory(root, manifest), { recursive: true, force: true })
}

export function pruneConidiadMigrationBlobStaging(
  stagedManifests: readonly ConidiadMigrationManifest[],
  committedMigrations: readonly ConidiadMigrationRequestIdentity[],
  root: string
): void {
  pruneConidiadMigrationStagingDirectories(root, stagedManifests)
  pruneConidiadMigrationKeyedDirectories(join(root, RECEIVED_DIRECTORY), [
    ...stagedManifests,
    ...committedMigrations
  ])
}

function blobSetMismatch(descriptor: ConidiadMigrationBlobDescriptor): Error {
  return new Error(`conidiad_migration_blob_set_mismatch:${descriptor.blobKind}:${descriptor.key}`)
}

function receivedBlobIdentities(root: string, manifest: ConidiadMigrationManifest): string[] {
  const received = receivedBlobsDirectory(root, manifest)
  return CONIDIAD_MIGRATION_BLOB_KINDS.flatMap((blobKind) =>
    readDirectory(join(received, blobKind)).map((key) =>
      conidiadMigrationBlobIdentity({ blobKind, key })
    )
  )
}

function stagedBlobDescriptors(
  root: string,
  manifest: ConidiadMigrationManifest
): ConidiadMigrationBlobDescriptor[] {
  const staging = conidiadMigrationStagingDirectory(root, manifest)
  const descriptors: ConidiadMigrationBlobDescriptor[] = []
  for (const blobKind of CONIDIAD_MIGRATION_BLOB_KINDS) {
    for (const name of readDirectory(join(staging, blobKind))) {
      const match = STAGED_BLOB_NAME.exec(name)
      if (!match) {
        continue
      }
      try {
        descriptors.push(
          parseConidiadMigrationBlobDescriptor({
            blobKind,
            key: match[1],
            sha256: match[2],
            byteLength: Number(match[3])
          })
        )
      } catch {
        // Foreign names cannot belong to the staged set.
      }
    }
  }
  return descriptors
}

function readDirectory(path: string): string[] {
  try {
    return readdirSync(path).sort()
  } catch {
    return []
  }
}

function inspectReceivedBlob(
  root: string,
  manifest: ConidiadMigrationManifest,
  descriptor: ConidiadMigrationBlobDescriptor
): 'absent' | 'matching' | 'conflict' {
  return inspectConidiadMigrationFinalFile(
    getConidiadMigrationReceivedBlobPath(root, manifest, descriptor),
    descriptor
  )
}

function receivedBlobsDirectory(root: string, manifest: ConidiadMigrationRequestIdentity): string {
  return join(root, RECEIVED_DIRECTORY, conidiadMigrationStagingKey(manifest))
}

function stagedBlobPath(
  root: string,
  manifest: ConidiadMigrationManifest,
  descriptor: ConidiadMigrationBlobDescriptor
): string {
  return join(
    conidiadMigrationStagingDirectory(root, manifest),
    descriptor.blobKind,
    `${descriptor.key}.${descriptor.sha256}.${descriptor.byteLength}.part`
  )
}
