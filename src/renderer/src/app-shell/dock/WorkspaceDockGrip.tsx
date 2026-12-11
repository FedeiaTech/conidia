import { useCallback, useEffect, useState, type PointerEvent } from 'react'
import { GripHorizontal, GripVertical } from 'lucide-react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { createPortal } from 'react-dom'
import { dockDropGhost, takesWindowEdge } from './dock-drop-ghost'
import {
  RIGHT_SIDEBAR_BOTTOM_DEFAULT_HEIGHT,
  useRightSidebarDockSide,
  useWorkspaceDockSide,
  type RightSidebarDockSide
} from './workspace-dock'

// A click must not move the panel; only a real drag past this distance shows the drop zones.
const DRAG_THRESHOLD_PX = 24

type DragState = {
  startX: number
  startY: number
  active: boolean
  target: RightSidebarDockSide
  /** Takes the window edge, ahead of the other panel on the same side. */
  outermost: boolean
}

// The lowest part of the window is the bottom zone, for panels that can dock there.
const BOTTOM_ZONE_SHARE = 0.7

export function dockSideForPointer(
  clientX: number,
  viewportWidth: number,
  clientY = 0,
  viewportHeight = 1,
  allowBottom = false
): RightSidebarDockSide {
  if (allowBottom && clientY >= viewportHeight * BOTTOM_ZONE_SHARE) {
    return 'bottom'
  }
  return clientX >= viewportWidth / 2 ? 'right' : 'left'
}

export type DockablePanel = 'workspaces' | 'sidebar'

/** The other movable panel's box, when it already sits on the side the dragged one is aimed at. */
function otherPanelBox(
  panel: DockablePanel,
  target: RightSidebarDockSide,
  workspaceSide: RightSidebarDockSide,
  sidebarSide: RightSidebarDockSide
): { left: number; right: number } | null {
  const [otherSide, selector] =
    panel === 'sidebar'
      ? [workspaceSide, '[data-app-left-column]']
      : [sidebarSide, '[data-right-sidebar-panel]']
  return otherSide === target
    ? (document.querySelector(selector)?.getBoundingClientRect() ?? null)
    : null
}

/** Drag this grip toward either window edge to dock its panel there; panels dock independently. */
export function WorkspaceDockGrip({
  panel = 'workspaces',
  vertical = false
}: {
  panel?: DockablePanel
  /** A grip on a panel's side edge stands upright, clear of the window controls along the top. */
  vertical?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const workspaceSide = useWorkspaceDockSide()
  const sidebarSide = useRightSidebarDockSide()
  const side: RightSidebarDockSide = panel === 'workspaces' ? workspaceSide : sidebarSide
  const updateSettings = useAppStore((s) => s.updateSettings)
  const [drag, setDrag] = useState<DragState | null>(null)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      target: side,
      outermost: false
    })
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) {
      return
    }
    const moved =
      Math.abs(event.clientX - drag.startX) > DRAG_THRESHOLD_PX ||
      Math.abs(event.clientY - drag.startY) > DRAG_THRESHOLD_PX
    const target = dockSideForPointer(
      event.clientX,
      window.innerWidth,
      event.clientY,
      window.innerHeight,
      panel === 'sidebar'
    )
    const outermost = takesWindowEdge(
      target,
      event.clientX,
      window.innerWidth,
      otherPanelBox(panel, target, workspaceSide, sidebarSide)
    )
    setDrag({ ...drag, active: drag.active || moved, target, outermost })
  }

  const finish = useCallback(() => {
    if (drag?.active) {
      const shared = otherPanelBox(panel, drag.target, workspaceSide, sidebarSide) !== null
      void updateSettings(
        panel === 'workspaces'
          ? drag.target === 'bottom'
            ? {}
            : { workspaceDockSide: drag.target, rightSidebarDockInner: shared && drag.outermost }
          : { rightSidebarDockSide: drag.target, rightSidebarDockInner: shared && !drag.outermost }
      )
    }
    setDrag(null)
  }, [drag, panel, workspaceSide, sidebarSide, updateSettings])

  const ghostStyle = (target: RightSidebarDockSide, outermost: boolean): React.CSSProperties => {
    const state = useAppStore.getState()
    const listWidth =
      document.querySelector('[data-app-left-column]')?.getBoundingClientRect().width ?? 0
    const ghost = dockDropGhost({
      target,
      panelWidth: panel === 'sidebar' ? (state.rightSidebarWidth ?? 300) : Math.max(listWidth, 240),
      bottomHeight: state.settings?.rightSidebarBottomHeight ?? RIGHT_SIDEBAR_BOTTOM_DEFAULT_HEIGHT,
      other: otherPanelBox(panel, target, workspaceSide, sidebarSide),
      outermost,
      viewport: { width: window.innerWidth, height: window.innerHeight }
    })
    return { left: ghost.x, top: ghost.y, width: ghost.width, height: ghost.height }
  }

  useEffect(() => {
    if (!drag) {
      return
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrag(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drag])

  return (
    <>
      <div
        className="workspace-dock-grip"
        data-vertical={vertical ? '' : undefined}
        role="separator"
        aria-label={t('dock.grip.label', 'Drag to dock this panel on the other side')}
        title={t('dock.grip.title', 'Drag to the other side of the window')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={() => setDrag(null)}
      >
        {vertical ? <GripVertical size={12} /> : <GripHorizontal size={12} />}
      </div>
      {drag?.active
        ? // A portal, because the grip sits under transformed ancestors that would re-anchor a fixed ghost.
          createPortal(
            <div
              className="workspace-dock-ghost"
              style={ghostStyle(drag.target, drag.outermost)}
              aria-hidden
            />,
            document.body
          )
        : null}
    </>
  )
}
