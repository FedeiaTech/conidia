import { BrowserWindow, app, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { createArtifactStore, type ArtifactStore } from '../artifacts/artifact-store'
import type {
  ArtifactExportResult,
  ArtifactPreview,
  ArtifactResult
} from '../../shared/artifacts/artifact-ipc'
import type {
  ArtifactRecord,
  SaveArtifactContentInput,
  SaveArtifactInput
} from '../../shared/artifacts/artifact-types'

const TEXT_PREVIEW_BYTES = 512 * 1024
const IMAGE_PREVIEW_BYTES = 15 * 1024 * 1024

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp'
}

async function attempt<T>(work: () => Promise<T>): Promise<ArtifactResult<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export async function buildArtifactPreview(
  artifact: ArtifactRecord,
  filePath: string
): Promise<ArtifactPreview> {
  if (artifact.kind === 'markdown' || artifact.kind === 'text') {
    const bytes = await readFile(filePath)
    const truncated = bytes.length > TEXT_PREVIEW_BYTES
    const text = bytes.subarray(0, TEXT_PREVIEW_BYTES).toString('utf8')
    return { kind: artifact.kind, text, truncated }
  }
  const mime = IMAGE_MIME[extname(artifact.fileName).toLowerCase()]
  if (artifact.kind === 'image' && mime && artifact.sizeBytes <= IMAGE_PREVIEW_BYTES) {
    const bytes = await readFile(filePath)
    return { kind: 'image', dataUrl: `data:${mime};base64,${bytes.toString('base64')}` }
  }
  return { kind: 'external' }
}

export function registerArtifactsHandlers(
  ipc: IpcHandleRegistrar = ipcMain,
  store: ArtifactStore = createArtifactStore({
    rootDir: join(app.getPath('userData'), 'artifacts')
  })
): void {
  const findRecord = async (id: string): Promise<ArtifactRecord> => {
    const found = (await store.list()).find((artifact) => artifact.id === id)
    if (!found) {
      throw new Error('Artifact not found')
    }
    return found
  }

  ipc.handle('artifacts:list', () => store.list())
  ipc.handle('artifacts:save', (_event, input: SaveArtifactInput) =>
    attempt(() => store.save(input))
  )
  ipc.handle('artifacts:saveContent', (_event, input: SaveArtifactContentInput) =>
    attempt(() => store.saveContent(input))
  )
  ipc.handle('artifacts:rename', (_event, args: { id: string; name: string }) =>
    attempt(() => store.rename(args.id, args.name))
  )
  ipc.handle('artifacts:setTags', (_event, args: { id: string; tags: string[] }) =>
    attempt(() => store.setTags(args.id, Array.isArray(args.tags) ? args.tags : []))
  )
  ipc.handle('artifacts:remove', (_event, args: { id: string }) =>
    attempt(async () => {
      await store.remove(args.id)
      return null
    })
  )
  ipc.handle('artifacts:preview', (_event, args: { id: string }) =>
    attempt(async () =>
      buildArtifactPreview(await findRecord(args.id), await store.filePath(args.id))
    )
  )
  ipc.handle('artifacts:open', (_event, args: { id: string }) =>
    attempt(async () => {
      // Never launch arbitrary files (scripts, executables) an agent may have produced.
      if ((await findRecord(args.id)).kind === 'other') {
        throw new Error('This file type can only be opened from its folder')
      }
      const failure = await shell.openPath(await store.filePath(args.id))
      if (failure) {
        throw new Error(failure)
      }
      return null
    })
  )
  ipc.handle('artifacts:reveal', (_event, args: { id: string }) =>
    attempt(async () => {
      shell.showItemInFolder(await store.filePath(args.id))
      return null
    })
  )
  ipc.handle('artifacts:export', (event: IpcMainInvokeEvent, args: { ids: string[] }) =>
    attempt(async (): Promise<ArtifactExportResult> => {
      const ids = Array.isArray(args.ids) ? args.ids : []
      if (ids.length === 0) {
        throw new Error('Nothing to export')
      }
      const single = ids.length === 1 ? await findRecord(ids[0]) : null
      const options: Electron.SaveDialogOptions = {
        defaultPath: join(app.getPath('downloads'), single ? single.fileName : 'artifacts.zip'),
        filters: single ? undefined : [{ name: 'Zip', extensions: ['zip'] }]
      }
      const parent = BrowserWindow.fromWebContents(event.sender)
      const choice = parent
        ? await dialog.showSaveDialog(parent, options)
        : await dialog.showSaveDialog(options)
      if (choice.canceled || !choice.filePath) {
        return { status: 'canceled' }
      }
      await (single
        ? store.exportFile(single.id, choice.filePath)
        : store.exportZip(ids, choice.filePath))
      return { status: 'saved', path: choice.filePath }
    })
  )
}
