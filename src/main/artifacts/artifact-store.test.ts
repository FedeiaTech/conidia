import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync, strFromU8 } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createArtifactStore, type ArtifactStore } from './artifact-store'

let scratch: string
let root: string
let source: string
let store: ArtifactStore
let ids: number

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'conidia-artifacts-'))
  root = join(scratch, 'library')
  source = join(scratch, 'worktree')
  mkdirSync(source)
  ids = 0
  store = createArtifactStore({
    rootDir: root,
    now: () => new Date('2026-12-12T10:00:00.000Z'),
    newId: () => `id-${++ids}`
  })
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

function sourceFile(name: string, contents: string): string {
  const path = join(source, name)
  writeFileSync(path, contents)
  return path
}

describe('artifact store', () => {
  it('copies a saved file into the library and records it in the index', async () => {
    const path = sourceFile('report.md', '# Report')
    const saved = await store.save({
      sourcePath: path,
      colonyId: 'wt-1',
      colonyName: 'fix-login',
      agent: 'claude'
    })

    expect(saved).toEqual({
      id: 'id-1',
      name: 'report.md',
      fileName: 'report.md',
      kind: 'markdown',
      sizeBytes: 8,
      sourcePath: path,
      colonyId: 'wt-1',
      colonyName: 'fix-login',
      agent: 'claude',
      tags: [],
      savedAt: '2026-12-12T10:00:00.000Z'
    })
    expect(readFileSync(await store.filePath('id-1'), 'utf8')).toBe('# Report')
    const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'))
    expect(index).toEqual({ version: 1, artifacts: [saved] })
  })

  it('stores text and binary content read from a remote colony', async () => {
    const note = await store.saveContent({
      sourcePath: '/home/dev/app/notes/plan.md',
      content: '# Plan',
      encoding: 'utf8',
      colonyId: 'wt-ssh',
      colonyName: 'remote colony',
      agent: 'claude'
    })
    expect(note).toMatchObject({
      id: 'id-1',
      name: 'plan.md',
      fileName: 'plan.md',
      kind: 'markdown',
      sizeBytes: 6,
      sourcePath: '/home/dev/app/notes/plan.md',
      colonyName: 'remote colony'
    })
    expect(readFileSync(join(root, 'files', 'id-1', 'plan.md'), 'utf8')).toBe('# Plan')

    const image = await store.saveContent({
      sourcePath: '/home/dev/app/shot.png',
      content: Buffer.from([137, 80, 78, 71]).toString('base64'),
      encoding: 'base64'
    })
    expect(image).toMatchObject({ kind: 'image', sizeBytes: 4 })
    expect([...readFileSync(join(root, 'files', 'id-2', 'shot.png'))]).toEqual([137, 80, 78, 71])
    expect((await store.list()).map((artifact) => artifact.id).sort()).toEqual(['id-1', 'id-2'])
  })

  it('rejects remote content without a path or over the size limit', async () => {
    await expect(
      store.saveContent({ sourcePath: '', content: 'x', encoding: 'utf8' })
    ).rejects.toThrow('Nothing to save')
    await expect(
      store.saveContent({
        sourcePath: '/big.bin',
        content: Buffer.alloc(100 * 1024 * 1024 + 1).toString('base64'),
        encoding: 'base64'
      })
    ).rejects.toThrow('File is larger than 100 MB')
    expect(existsSync(join(root, 'index.json'))).toBe(false)
  })

  it('keeps the copy after the source file is deleted', async () => {
    const path = sourceFile('notes.txt', 'keep me')
    await store.save({ sourcePath: path })
    rmSync(path)
    expect(readFileSync(await store.filePath('id-1'), 'utf8')).toBe('keep me')
  })

  it('lists artifacts newest first and survives a reload', async () => {
    let tick = 0
    const timed = createArtifactStore({
      rootDir: root,
      now: () => new Date(Date.UTC(2026, 11, 12, 10, tick++)),
      newId: () => `id-${++ids}`
    })
    await timed.save({ sourcePath: sourceFile('a.txt', 'a') })
    await timed.save({ sourcePath: sourceFile('b.txt', 'b') })

    const reloaded = createArtifactStore({ rootDir: root })
    expect((await reloaded.list()).map((artifact) => artifact.name)).toEqual(['b.txt', 'a.txt'])
  })

  it('rejects folders and missing files without touching the index', async () => {
    await expect(store.save({ sourcePath: source })).rejects.toThrow('Only files can be saved')
    await expect(store.save({ sourcePath: join(source, 'nope.txt') })).rejects.toThrow()
    expect(await store.list()).toEqual([])
    expect(existsSync(join(root, 'index.json'))).toBe(false)
  })

  it('renames and tags an artifact', async () => {
    await store.save({ sourcePath: sourceFile('draft.html', '<p>hi</p>') })
    const renamed = await store.rename('id-1', '  Landing draft  ')
    expect(renamed.name).toBe('Landing draft')
    const tagged = await store.setTags('id-1', [' UI ', 'ui', '', 'Review'])
    expect(tagged.tags).toEqual(['ui', 'review'])
    await expect(store.rename('id-1', '   ')).rejects.toThrow('Name cannot be empty')
  })

  it('deletes the record and its stored copy', async () => {
    await store.save({ sourcePath: sourceFile('x.png', 'png') })
    const stored = await store.filePath('id-1')
    await store.remove('id-1')
    expect(await store.list()).toEqual([])
    expect(existsSync(stored)).toBe(false)
  })

  it('refuses unknown ids and ids that try to leave the library', async () => {
    await expect(store.remove('missing')).rejects.toThrow('Artifact not found')
    await expect(store.filePath('../index')).rejects.toThrow('Artifact not found')
  })

  it('exports one file and a zip of several', async () => {
    await store.save({ sourcePath: sourceFile('a.md', 'A') })
    await store.save({ sourcePath: sourceFile('a.md', 'A2') })
    const single = join(scratch, 'out.md')
    await store.exportFile('id-1', single)
    expect(readFileSync(single, 'utf8')).toBe('A')

    const zipPath = join(scratch, 'out.zip')
    await store.exportZip(['id-1', 'id-2'], zipPath)
    const entries = unzipSync(readFileSync(zipPath))
    expect(Object.keys(entries).sort()).toEqual(['a (2).md', 'a.md'])
    expect(strFromU8(entries['a (2).md'])).toBe('A2')
  })
})
