import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const artifactsApi = {
  list: () => ipcRenderer.invoke('artifacts:list'),
  save: (input) => ipcRenderer.invoke('artifacts:save', input),
  saveContent: (input) => ipcRenderer.invoke('artifacts:saveContent', input),
  rename: (args) => ipcRenderer.invoke('artifacts:rename', args),
  setTags: (args) => ipcRenderer.invoke('artifacts:setTags', args),
  remove: (args) => ipcRenderer.invoke('artifacts:remove', args),
  preview: (args) => ipcRenderer.invoke('artifacts:preview', args),
  open: (args) => ipcRenderer.invoke('artifacts:open', args),
  reveal: (args) => ipcRenderer.invoke('artifacts:reveal', args),
  export: (args) => ipcRenderer.invoke('artifacts:export', args)
} satisfies PreloadApi['artifacts']
