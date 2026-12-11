import {
  dockedDeltaSign,
  maxBottomDockHeight,
  RIGHT_SIDEBAR_BOTTOM_DEFAULT_HEIGHT,
  RIGHT_SIDEBAR_BOTTOM_MIN_HEIGHT,
  useRightSidebarDockSide,
  type RightSidebarDockSide
} from '@/app-shell/dock/workspace-dock'
import { useLayoutEffect } from 'react'
import { useSidebarResize } from '@/hooks/useSidebarResize'
import { useAppStore } from '@/store'
import { RIGHT_SIDEBAR_MIN_WIDTH } from './layout/right-sidebar-width'

/** Sizes the right sidebar along its dock axis: width at either side, height at the bottom. */
export function useRightSidebarDockResize({
  isOpen,
  width,
  maxWidth,
  extraWidth,
  setWidth
}: {
  isOpen: boolean
  width: number
  maxWidth: number
  extraWidth: number
  setWidth: (width: number) => void
}): {
  dockSide: RightSidebarDockSide
  atBottom: boolean
  containerRef: React.RefObject<HTMLDivElement | null>
  isResizing: boolean
  onResizeStart: (event: React.MouseEvent) => void
} {
  const dockSide = useRightSidebarDockSide()
  const atBottom = dockSide === 'bottom'
  const savedHeight = useAppStore((s) => s.settings?.rightSidebarBottomHeight)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const maxHeight = maxBottomDockHeight(window.innerHeight)
  const height = Math.min(
    maxHeight,
    Math.max(RIGHT_SIDEBAR_BOTTOM_MIN_HEIGHT, savedHeight ?? RIGHT_SIDEBAR_BOTTOM_DEFAULT_HEIGHT)
  )
  const resize = useSidebarResize<HTMLDivElement>(
    atBottom
      ? {
          isOpen,
          width: height,
          minWidth: RIGHT_SIDEBAR_BOTTOM_MIN_HEIGHT,
          maxWidth: maxHeight,
          deltaSign: -1,
          axis: 'y',
          setWidth: (next) => void updateSettings({ rightSidebarBottomHeight: next }),
          applyRenderedSize: (container, size) => {
            container.style.width = ''
            container.style.height = isOpen ? `${size}px` : '0px'
          }
        }
      : {
          isOpen,
          width,
          minWidth: RIGHT_SIDEBAR_MIN_WIDTH,
          maxWidth,
          deltaSign: dockedDeltaSign(-1, dockSide === 'left' ? 'left' : 'right'),
          renderedExtraWidth: extraWidth,
          setWidth
        }
  )
  // Leaving the bottom dock must not carry its inline height into a side dock.
  const { containerRef } = resize
  useLayoutEffect(() => {
    if (!atBottom) {
      containerRef.current?.style.removeProperty('height')
    }
  }, [atBottom, containerRef])
  return { dockSide, atBottom, ...resize }
}
