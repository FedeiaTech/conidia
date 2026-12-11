import React from 'react'
import { WorkspaceDockGrip } from '@/app-shell/dock/WorkspaceDockGrip'
import { cn } from '@/lib/class-names'
import { PanelDragHandleBand } from '../pane-resize/PaneSplitResizeHandle'

/** The open sidebar's dock grip and its resize edge; the edge faces the workspace on any dock side. */
export function RightSidebarDockEdge({
  handleRef,
  atBottom,
  isResizing,
  onResizeStart
}: {
  handleRef: React.RefObject<HTMLDivElement | null>
  atBottom: boolean
  isResizing: boolean
  onResizeStart: (event: React.MouseEvent) => void
}): React.JSX.Element {
  return (
    <>
      {/* Mid-height on the side edge, so it never sits under the window controls along the top. */}
      <div
        className={cn(
          'right-sidebar-dock-grip absolute z-30',
          atBottom ? 'top-0 left-1/2 -translate-x-1/2' : 'top-1/2 left-0 -translate-y-1/2'
        )}
      >
        <WorkspaceDockGrip panel="sidebar" vertical={!atBottom} />
      </div>
      <div
        ref={handleRef}
        data-right-sidebar-resize-handle=""
        className={cn(
          'panel-drag-handle absolute top-0 left-0 z-20',
          atBottom
            ? 'is-horizontal h-1 w-full cursor-row-resize'
            : 'is-vertical is-edge-left h-full w-1 cursor-col-resize',
          isResizing && 'is-dragging'
        )}
        onMouseDown={onResizeStart}
      >
        <PanelDragHandleBand />
      </div>
    </>
  )
}
