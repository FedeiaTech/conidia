import type { HostNotificationSettings } from './notification-settings-types'

const NEEDS_INPUT_STATES: ReadonlySet<string | undefined> = new Set([
  'blocked',
  'waiting',
  'needs-input'
])

type SourceGateSettings = HostNotificationSettings

/** The desktop's per-source preferences; paired phones receive an alert only when this allows it. */
export function isNotificationSourceEnabled(
  settings: SourceGateSettings,
  source: string,
  agentState: string | undefined
): boolean {
  if (!settings.enabled) {
    return false
  }
  if (source === 'terminal-bell') {
    return settings.terminalBell
  }
  if (source !== 'agent-task-complete') {
    return true
  }
  return NEEDS_INPUT_STATES.has(agentState) ? settings.agentNeedsInput : settings.agentTaskComplete
}
