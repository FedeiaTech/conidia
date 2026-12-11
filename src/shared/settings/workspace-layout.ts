/** Window arrangements Conidia offers; classic keeps the original sidebar layout. */
export const WORKSPACE_LAYOUT_IDS = ['canvas', 'cockpit', 'dock', 'classic'] as const

export type WorkspaceLayoutId = (typeof WORKSPACE_LAYOUT_IDS)[number]

export const DEFAULT_WORKSPACE_LAYOUT: WorkspaceLayoutId = 'canvas'

export function normalizeWorkspaceLayout(value: unknown): WorkspaceLayoutId {
  return WORKSPACE_LAYOUT_IDS.includes(value as WorkspaceLayoutId)
    ? (value as WorkspaceLayoutId)
    : DEFAULT_WORKSPACE_LAYOUT
}

/** Every layout except classic shows the navigation rail. */
export function workspaceLayoutShowsRail(layout: WorkspaceLayoutId): boolean {
  return layout !== 'classic'
}

/** Cockpit and dock lift the rail out of the left column, so it reserves no column width. */
export function workspaceLayoutDetachesRail(layout: WorkspaceLayoutId): boolean {
  return layout === 'cockpit' || layout === 'dock'
}

/** The workspace list starts on the left in every layout, clear of the window controls; the user can dock it right. */
export function defaultDockSideForLayout(_layout: WorkspaceLayoutId): 'left' | 'right' {
  return 'left'
}
