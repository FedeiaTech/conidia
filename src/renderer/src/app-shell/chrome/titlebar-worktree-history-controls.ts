import type { UISlice } from '@/store/slices/ui/ui-slice-contract'

export function shouldShowWorktreeHistoryControls(activeView: UISlice['activeView']): boolean {
  return (
    activeView === 'terminal' ||
    activeView === 'tasks' ||
    activeView === 'automations' ||
    activeView === 'artifacts' ||
    activeView === 'skills'
  )
}

/** Back/forward act on the active view, when that view shows the controls. */
export function canNavigateWorktreeHistory(state: Pick<UISlice, 'activeView'>): boolean {
  return shouldShowWorktreeHistoryControls(state.activeView)
}
