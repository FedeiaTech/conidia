import type { ActivityBarItem } from './activity-bar-buttons'

type RightSidebarActivityVisibilityState = {
  isFolder: boolean
  isFolderWorkspace: boolean
  /** The workspace runs on an SSH host (directly or through its managed server) or a paired server. */
  hasRemoteHost: boolean
  /** The focused native chat has started orchestration workers, which the Activity panel lists. */
  hasChatWorkers?: boolean
}

export function getVisibleRightSidebarActivityItems(
  items: ActivityBarItem[],
  {
    isFolder,
    isFolderWorkspace,
    hasRemoteHost,
    hasChatWorkers = false
  }: RightSidebarActivityVisibilityState
): ActivityBarItem[] {
  return items.filter((item) =>
    item.workersOnly
      ? hasChatWorkers
      : (!item.gitOnly || !isFolder || (isFolderWorkspace && item.id === 'source-control')) &&
        (!item.folderOnly || isFolderWorkspace) &&
        (!item.remoteHostOnly || hasRemoteHost)
  )
}
