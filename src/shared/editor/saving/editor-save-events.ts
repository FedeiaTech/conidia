export const CONIDIA_EDITOR_SAVE_DIRTY_FILES_EVENT = 'conidia:editor-save-dirty-files'
export const CONIDIA_EDITOR_PREPARE_HOT_EXIT_EVENT = 'conidia:editor-prepare-hot-exit'

export type EditorSaveDirtyFilesDetail = {
  claim: () => void
  resolve: () => void
  reject: (message: string) => void
}

export type EditorPrepareHotExitDetail = EditorSaveDirtyFilesDetail
