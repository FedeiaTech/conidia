import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createArtifactStore, type ArtifactStore } from '../artifacts/artifact-store'
import type { IpcHandleListener } from './lazy-ipc-handle-group'

const electron = vi.hoisted(() => ({
  openPath: vi.fn(async (_path: string) => ''),
  showItemInFolder: vi.fn()
}))

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  shell: { openPath: electron.openPath, showItemInFolder: electron.showItemInFolder },
  app: { getPath: () => tmpdir() },
  dialog: { showSaveDialog: vi.fn() },
  BrowserWindow: { fromWebContents: () => null }
}))

const { registerArtifactsHandlers } = await import('./artifacts')

let scratch: string
let store: ArtifactStore
let handlers: Map<string, IpcHandleListener>

type IpcReply = { ok: boolean; value: { id: string; dataUrl?: string }; error?: string }

async function invoke(channel: string, args?: unknown): Promise<IpcReply> {
  return (await handlers.get(channel)?.({} as never, args)) as IpcReply
}

async function saveFile(name: string, contents: string): Promise<string> {
  const path = join(scratch, name)
  writeFileSync(path, contents)
  const result = await invoke('artifacts:save', { sourcePath: path, colonyName: 'demo' })
  expect(result.ok).toBe(true)
  return result.value.id
}

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'conidia-artifact-ipc-'))
  store = createArtifactStore({ rootDir: join(scratch, 'library') })
  handlers = new Map()
  registerArtifactsHandlers(
    { handle: (channel, listener) => handlers.set(channel, listener) },
    store
  )
  electron.openPath.mockClear()
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

describe('artifacts IPC', () => {
  it('previews markdown as text and images as a data URL', async () => {
    const markdownId = await saveFile('notes.md', '# Hi')
    const imageId = await saveFile('dot.png', 'png-bytes')

    expect(await invoke('artifacts:preview', { id: markdownId })).toEqual({
      ok: true,
      value: { kind: 'markdown', text: '# Hi', truncated: false }
    })
    const image = await invoke('artifacts:preview', { id: imageId })
    expect(image.value.dataUrl).toBe(
      `data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}`
    )
  })

  it('opens documents with the system app but never unknown file types', async () => {
    const htmlId = await saveFile('page.html', '<p>x</p>')
    const scriptId = await saveFile('run.bat', 'echo hi')

    expect(await invoke('artifacts:open', { id: htmlId })).toEqual({ ok: true, value: null })
    expect(electron.openPath).toHaveBeenCalledTimes(1)
    expect(await invoke('artifacts:open', { id: scriptId })).toEqual({
      ok: false,
      error: 'This file type can only be opened from its folder'
    })
    expect(electron.openPath).toHaveBeenCalledTimes(1)
  })

  it('reports errors instead of throwing across IPC', async () => {
    expect(await invoke('artifacts:rename', { id: 'missing', name: 'x' })).toEqual({
      ok: false,
      error: 'Artifact not found'
    })
    expect(await invoke('artifacts:list')).toEqual([])
  })
})
