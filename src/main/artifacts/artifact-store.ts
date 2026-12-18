import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { zipSync } from 'fflate'
import {
  ARTIFACT_MAX_FILE_BYTES,
  artifactKindForFileName,
  normalizeArtifactTags,
  type ArtifactRecord,
  type SaveArtifactContentInput,
  type SaveArtifactInput
} from '../../shared/artifacts/artifact-types'
import { writeFileAtomically } from '../filesystem/atomic-file-publication'

export type ArtifactStore = {
  list: () => Promise<ArtifactRecord[]>
  save: (input: SaveArtifactInput) => Promise<ArtifactRecord>
  saveContent: (input: SaveArtifactContentInput) => Promise<ArtifactRecord>
  rename: (id: string, name: string) => Promise<ArtifactRecord>
  setTags: (id: string, tags: readonly string[]) => Promise<ArtifactRecord>
  remove: (id: string) => Promise<void>
  /** Absolute path of the stored copy. Throws for unknown ids. */
  filePath: (id: string) => Promise<string>
  exportFile: (id: string, destinationPath: string) => Promise<void>
  exportZip: (ids: readonly string[], destinationPath: string) => Promise<void>
}

type ArtifactIndex = { version: 1; artifacts: ArtifactRecord[] }

const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/

export function createArtifactStore({
  rootDir,
  now = () => new Date(),
  newId = randomUUID
}: {
  rootDir: string
  now?: () => Date
  newId?: () => string
}): ArtifactStore {
  const indexPath = join(rootDir, 'index.json')
  const filesDir = join(rootDir, 'files')
  let cache: ArtifactRecord[] | null = null
  // Serializes writes so two quick saves never lose an index entry.
  let queue: Promise<unknown> = Promise.resolve()

  const load = async (): Promise<ArtifactRecord[]> => {
    if (cache) {
      return cache
    }
    try {
      const parsed = JSON.parse(await readFile(indexPath, 'utf8')) as Partial<ArtifactIndex>
      cache = Array.isArray(parsed.artifacts) ? parsed.artifacts.filter(isArtifactRecord) : []
    } catch {
      cache = []
    }
    return cache
  }

  const persist = async (artifacts: ArtifactRecord[]): Promise<void> => {
    await mkdir(rootDir, { recursive: true })
    const index: ArtifactIndex = { version: 1, artifacts }
    writeFileAtomically(indexPath, `${JSON.stringify(index, null, 2)}\n`)
    cache = artifacts
  }

  const serialized = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work)
    queue = next.catch(() => undefined)
    return next
  }

  const find = (artifacts: ArtifactRecord[], id: string): ArtifactRecord => {
    const found = SAFE_ID.test(id) ? artifacts.find((artifact) => artifact.id === id) : undefined
    if (!found) {
      throw new Error('Artifact not found')
    }
    return found
  }

  const storedPath = (artifact: ArtifactRecord): string =>
    join(filesDir, artifact.id, artifact.fileName)

  const update = (id: string, change: (artifact: ArtifactRecord) => ArtifactRecord) =>
    serialized(async () => {
      const artifacts = await load()
      const updated = change(find(artifacts, id))
      await persist(artifacts.map((artifact) => (artifact.id === id ? updated : artifact)))
      return updated
    })

  const add = (
    input: SaveArtifactInput,
    sizeBytes: number,
    writeStored: (destination: string) => Promise<void>
  ): Promise<ArtifactRecord> =>
    serialized(async () => {
      if (sizeBytes > ARTIFACT_MAX_FILE_BYTES) {
        throw new Error('File is larger than 100 MB')
      }
      const id = newId()
      if (!SAFE_ID.test(id)) {
        throw new Error('Invalid artifact id')
      }
      const fileName = safeFileName(basename(input.sourcePath))
      const artifact: ArtifactRecord = {
        id,
        name: basename(input.sourcePath),
        fileName,
        kind: artifactKindForFileName(fileName),
        sizeBytes,
        sourcePath: input.sourcePath,
        colonyId: input.colonyId ?? null,
        colonyName: input.colonyName ?? null,
        agent: input.agent ?? null,
        tags: [],
        savedAt: now().toISOString()
      }
      const artifacts = await load()
      await mkdir(join(filesDir, id), { recursive: true })
      await writeStored(storedPath(artifact))
      await persist([...artifacts, artifact])
      return artifact
    })

  return {
    list: async () =>
      [...(await load())].sort((left, right) => right.savedAt.localeCompare(left.savedAt)),

    save: async (input) => {
      const info = await stat(input.sourcePath)
      if (!info.isFile()) {
        throw new Error('Only files can be saved')
      }
      return add(input, info.size, (destination) => copyFile(input.sourcePath, destination))
    },

    saveContent: async (input) => {
      if (typeof input.content !== 'string' || !input.sourcePath) {
        throw new Error('Nothing to save')
      }
      const bytes = Buffer.from(input.content, input.encoding === 'base64' ? 'base64' : 'utf8')
      return add(input, bytes.byteLength, (destination) => writeFile(destination, bytes))
    },

    rename: (id, name) =>
      update(id, (artifact) => {
        const trimmed = name.trim().slice(0, 200)
        if (!trimmed) {
          throw new Error('Name cannot be empty')
        }
        return { ...artifact, name: trimmed }
      }),

    setTags: (id, tags) =>
      update(id, (artifact) => ({ ...artifact, tags: normalizeArtifactTags(tags) })),

    remove: (id) =>
      serialized(async () => {
        const artifacts = await load()
        const artifact = find(artifacts, id)
        await persist(artifacts.filter((entry) => entry.id !== id))
        await rm(join(filesDir, artifact.id), { recursive: true, force: true })
      }),

    filePath: async (id) => storedPath(find(await load(), id)),

    exportFile: async (id, destinationPath) => {
      const artifact = find(await load(), id)
      await copyFile(storedPath(artifact), destinationPath)
    },

    exportZip: async (ids, destinationPath) => {
      const artifacts = await load()
      const entries: Record<string, Uint8Array> = {}
      for (const id of ids) {
        const artifact = find(artifacts, id)
        entries[uniqueEntryName(entries, artifact.fileName)] = await readFile(storedPath(artifact))
      }
      await writeFile(destinationPath, zipSync(entries))
    }
  }
}

function safeFileName(name: string): string {
  // Windows rejects these characters; the index keeps the original name for display.
  const cleaned = [...name]
    .map((char) => (char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? '_' : char))
    .join('')
    .trim()
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned.slice(0, 180) : 'artifact'
}

function uniqueEntryName(entries: Record<string, Uint8Array>, fileName: string): string {
  if (!(fileName in entries)) {
    return fileName
  }
  const extension = extname(fileName)
  const stem = fileName.slice(0, fileName.length - extension.length)
  let counter = 2
  while (`${stem} (${counter})${extension}` in entries) {
    counter++
  }
  return `${stem} (${counter})${extension}`
}

function isArtifactRecord(value: unknown): value is ArtifactRecord {
  if (!value || typeof value !== 'object') {
    return false
  }
  const record = value as Partial<ArtifactRecord>
  return (
    typeof record.id === 'string' &&
    SAFE_ID.test(record.id) &&
    typeof record.name === 'string' &&
    typeof record.fileName === 'string' &&
    safeFileName(record.fileName) === record.fileName &&
    typeof record.savedAt === 'string' &&
    Array.isArray(record.tags)
  )
}
