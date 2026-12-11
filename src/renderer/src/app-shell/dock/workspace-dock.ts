import { useEffect } from 'react'
import { useAppStore } from '@/store'
import {
  defaultDockSideForLayout,
  normalizeWorkspaceLayout,
  type WorkspaceLayoutId
} from '../../../../shared/settings/workspace-layout'

export type WorkspaceDockSide = 'left' | 'right'
export type RightSidebarDockSide = WorkspaceDockSide | 'bottom'

export const RIGHT_SIDEBAR_BOTTOM_MIN_HEIGHT = 160
export const RIGHT_SIDEBAR_BOTTOM_DEFAULT_HEIGHT = 300

/** The bottom dock never takes more than this share of the window, so the workspace stays usable. */
export function maxBottomDockHeight(windowHeight: number): number {
  return Math.max(RIGHT_SIDEBAR_BOTTOM_MIN_HEIGHT, Math.round(windowHeight * 0.6))
}

export function useWorkspaceLayout(): WorkspaceLayoutId {
  return useAppStore((s) => normalizeWorkspaceLayout(s.settings?.workspaceLayout))
}

/** Where the workspace list and app rail sit. */
export function useWorkspaceDockSide(): WorkspaceDockSide {
  return useAppStore((s) => {
    const saved = s.settings?.workspaceDockSide
    if (saved === 'left' || saved === 'right') {
      return saved
    }
    return defaultDockSideForLayout(normalizeWorkspaceLayout(s.settings?.workspaceLayout))
  })
}

/** Where the right sidebar sits; it moves on its own and may share an edge with the workspace list. */
export function useRightSidebarDockSide(): RightSidebarDockSide {
  return useAppStore((s) => {
    const saved = s.settings?.rightSidebarDockSide
    return saved === 'left' || saved === 'bottom' ? saved : 'right'
  })
}

/** Whether the sidebar sits between the workspace list and the workspace, on a side they share. */
export function useRightSidebarInner(): boolean {
  const listSide = useWorkspaceDockSide()
  const sidebarSide = useRightSidebarDockSide()
  const inner = useAppStore((s) => s.settings?.rightSidebarDockInner === true)
  return inner && sidebarSide === listSide
}

/** Resize drags measure from the inner edge, so a docked-right panel grows when the pointer moves left. */
export function dockedDeltaSign(defaultSign: 1 | -1, side: WorkspaceDockSide): 1 | -1 {
  return side === 'right' ? (defaultSign === 1 ? -1 : 1) : defaultSign
}

/** CSS arranges the shell from root attributes, so no layout component needs a second DOM shape. */
export function useApplyWorkspaceDockAttribute(): void {
  const side = useWorkspaceDockSide()
  const sidebarSide = useRightSidebarDockSide()
  const layout = useWorkspaceLayout()
  useEffect(() => {
    const root = document.documentElement
    if (side === 'right') {
      root.dataset.workspaceDock = 'right'
    } else {
      delete root.dataset.workspaceDock
    }
    if (sidebarSide !== 'right') {
      root.dataset.sidebarDock = sidebarSide
    } else {
      delete root.dataset.sidebarDock
    }
    root.dataset.workspaceLayout = layout
  }, [side, sidebarSide, layout])
}
