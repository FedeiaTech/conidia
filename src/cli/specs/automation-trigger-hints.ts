import type { AutomationScheduleRefusalHints } from '../../shared/automations/scheduling/automation-schedule-refusal'

export const TRIGGER_REPEATS_NOTE = 'A trigger always repeats until the automation is removed.'

export const TRIGGER_REFUSAL_HINTS: AutomationScheduleRefusalHints = {
  extraForms: 'hourly, daily, weekdays, weekly'
}
