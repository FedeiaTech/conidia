import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const updatesApi = {
  install: () => ipcRenderer.invoke('updates:install')
} satisfies PreloadApi['updates']
