import { homedir } from 'node:os'
import { createInitialFolderWorkspaceState } from '../../../../shared/folder-workspaces/initial-folder-workspace-state'
import type { PersistedState } from '../../../../shared/conidia-profiles/persisted-state-types'
import { createLocalProjectRecord } from '../../../workspaces/catalog/local-project-record'

export function createInitialHomeWorkspaceState(state: PersistedState): PersistedState {
  const home = createLocalProjectRecord({ path: homedir(), kind: 'folder', displayName: 'Home' })
  return createInitialFolderWorkspaceState(state, home)
}

/** The home project used to be named "~"; it reads as a leftover, so it is shown as Home. */
export function renameTildeHomeProject(state: PersistedState): PersistedState {
  const metaEntries = Object.entries(state.worktreeMeta ?? {})
  const tildeMeta = metaEntries.some(([, meta]) => meta?.displayName === '~')
  if (!tildeMeta && !state.repos?.some((repo) => repo.displayName === '~')) {
    return state
  }
  return {
    ...state,
    repos: (state.repos ?? []).map((repo) =>
      repo.displayName === '~' ? { ...repo, displayName: 'Home' } : repo
    ),
    worktreeMeta: Object.fromEntries(
      metaEntries.map(([id, meta]) => [
        id,
        meta?.displayName === '~' ? { ...meta, displayName: 'Home' } : meta
      ])
    )
  }
}
