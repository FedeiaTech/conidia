import { useAppStore } from '@/store/index'

export function recordCreatedTerminalPaneSplit(createdPane: unknown): boolean {
  if (!createdPane) {
    return false
  }
  useAppStore.getState().recordFeatureInteraction('terminal-pane-split')
  return true
}
