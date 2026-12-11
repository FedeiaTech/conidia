export type AppRailOrientation = 'vertical' | 'horizontal'

/** APG toolbar keys; the arrow pair follows the rail's orientation. Null means the key is not a roving key. */
export function nextAppRailFocusIndex(
  key: string,
  current: number,
  count: number,
  orientation: AppRailOrientation = 'vertical'
): number | null {
  if (count === 0) {
    return null
  }
  const nextKey = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown'
  const previousKey = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp'
  switch (key) {
    case nextKey:
      return (current + 1) % count
    case previousKey:
      return (current - 1 + count) % count
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}
