import type { RightSidebarDockSide } from './workspace-dock'

export type DockDropGhost = { x: number; y: number; width: number; height: number }

type Box = { left: number; right: number }

/**
 * The outline a dragged panel will fill once dropped: its own size, against the window edge, or against
 * the inner edge of the panel already on that side when the dragged one goes second.
 */
export function dockDropGhost({
  target,
  panelWidth,
  bottomHeight,
  other,
  outermost,
  viewport
}: {
  target: RightSidebarDockSide
  panelWidth: number
  bottomHeight: number
  /** The other movable panel, when it already sits on the target side. */
  other: Box | null
  /** Whether the dragged panel takes the window edge, pushing the other one inward. */
  outermost: boolean
  viewport: { width: number; height: number }
}): DockDropGhost {
  if (target === 'bottom') {
    return {
      x: 0,
      y: viewport.height - bottomHeight,
      width: viewport.width,
      height: bottomHeight
    }
  }
  const beside = outermost ? null : other
  const x = target === 'left' ? (beside?.right ?? 0) : (beside?.left ?? viewport.width) - panelWidth
  return { x, y: 0, width: panelWidth, height: viewport.height }
}

/** Dropping beside the other panel: the one nearer the window edge goes outermost. */
export function takesWindowEdge(
  target: RightSidebarDockSide,
  clientX: number,
  viewportWidth: number,
  other: Box | null
): boolean {
  if (!other || target === 'bottom') {
    return false
  }
  const halfOther = (other.right - other.left) / 2
  return target === 'left' ? clientX < halfOther : viewportWidth - clientX < halfOther
}
