import { app, BrowserWindow, dialog } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { translateMain } from '../i18n/main-i18n'
import { mainProcessState as state } from '../startup/main-process-state'
import { handleSettingsSet } from '../ipc/settings/settings-set-handler'
import { buildSettingsExport, parseSettingsImport } from './settings-transfer'

const JSON_FILTER = { name: 'Conidia settings', extensions: ['json'] }

function parentWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? state.mainWindow ?? undefined
}

async function showMessage(
  type: 'info' | 'error',
  message: string,
  detail?: string
): Promise<void> {
  const options = { type, message, detail, buttons: ['OK'] }
  const window = parentWindow()
  await (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
}

export async function exportSettingsToFile(): Promise<void> {
  const store = state.store
  if (!store) {
    return
  }
  const options = {
    title: translateMain('settingsTransfer.exportTitle', 'Export Settings'),
    defaultPath: join(app.getPath('documents'), 'conidia-settings.json'),
    filters: [JSON_FILTER]
  }
  const window = parentWindow()
  const choice = await (window
    ? dialog.showSaveDialog(window, options)
    : dialog.showSaveDialog(options))
  if (choice.canceled || !choice.filePath) {
    return
  }
  try {
    const file = buildSettingsExport(store.getSettings(), app.getVersion())
    await writeFile(choice.filePath, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
    await showMessage(
      'info',
      translateMain('settingsTransfer.exported', 'Settings exported.'),
      translateMain(
        'settingsTransfer.exportedDetail',
        'Saved to {{path}}. Keys, accounts and folders of this computer are not included.',
        { path: choice.filePath }
      )
    )
  } catch (error) {
    await showMessage(
      'error',
      translateMain('settingsTransfer.exportFailed', 'Could not export the settings.'),
      error instanceof Error ? error.message : String(error)
    )
  }
}

export async function importSettingsFromFile(): Promise<void> {
  const store = state.store
  if (!store) {
    return
  }
  const options = {
    title: translateMain('settingsTransfer.importTitle', 'Import Settings'),
    defaultPath: app.getPath('documents'),
    filters: [JSON_FILTER],
    properties: ['openFile' as const]
  }
  const window = parentWindow()
  const choice = await (window
    ? dialog.showOpenDialog(window, options)
    : dialog.showOpenDialog(options))
  const filePath = choice.filePaths[0]
  if (choice.canceled || !filePath) {
    return
  }
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch (error) {
    await showMessage(
      'error',
      translateMain('settingsTransfer.importFailed', 'Could not import the settings.'),
      error instanceof Error ? error.message : String(error)
    )
    return
  }
  const parsed = parseSettingsImport(text)
  if (!parsed.ok) {
    await showMessage(
      'error',
      translateMain('settingsTransfer.importFailed', 'Could not import the settings.'),
      parsed.error === 'newer-version'
        ? translateMain(
            'settingsTransfer.newerVersion',
            'This file was exported by a newer version of Conidia. Update Conidia and try again.'
          )
        : translateMain(
            'settingsTransfer.invalidFile',
            'This is not a settings file exported by Conidia.'
          )
    )
    return
  }
  try {
    await handleSettingsSet(store, state.agentAwakeService ?? undefined, undefined, parsed.settings)
    await showMessage(
      'info',
      translateMain('settingsTransfer.imported', 'Settings imported.'),
      translateMain(
        'settingsTransfer.importedDetail',
        'Your keys, accounts and folders on this computer were kept.'
      )
    )
  } catch (error) {
    await showMessage(
      'error',
      translateMain('settingsTransfer.importFailed', 'Could not import the settings.'),
      error instanceof Error ? error.message : String(error)
    )
  }
}
