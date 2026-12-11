import type { FolderWorkspace } from '../../../shared/folder-workspaces/folder-workspace-types'
import {
  type StateWriteOptions,
  withUnreadStateHint
} from '../loading-store/profile-writing/write-scheduling'

/** What one folder workspace update tells write observers about its unread flags. */
export function folderWorkspaceWriteOptions(
  workspace: FolderWorkspace,
  previous: Pick<FolderWorkspace, 'isUnread' | 'isArchived' | 'folderPath'>
): StateWriteOptions | undefined {
  // A retired source server's folders are hidden by path, so a move can change the count.
  return previous.folderPath === workspace.folderPath
    ? withUnreadStateHint(undefined, previous, workspace)
    : undefined
}
