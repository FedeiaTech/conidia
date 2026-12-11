// The attention view sorts workspaces by what they need from the person, most urgent first.

export type AttentionLane = 'needs-you' | 'working' | 'ready' | 'idle'

export const ATTENTION_LANE_ORDER: readonly AttentionLane[] = [
  'needs-you',
  'working',
  'ready',
  'idle'
]

/** The English copy; the desktop localizes its own. */
export const ATTENTION_LANE_LABELS: Record<AttentionLane, string> = {
  'needs-you': 'Needs you',
  working: 'Working',
  ready: 'Ready to review',
  idle: 'Idle'
}

export function getAttentionLaneKey(lane: AttentionLane): string {
  return `attention:${lane}`
}

/** Failed or blocked work waits on the person; a finished turn waits on their review. */
export function attentionLaneOfActivity(status: string): AttentionLane {
  switch (status) {
    case 'permission':
    case 'failed':
    case 'interrupted':
    case 'unconfirmed':
      return 'needs-you'
    case 'working':
    case 'monitoring':
      return 'working'
    case 'done':
      return 'ready'
    default:
      return 'idle'
  }
}
