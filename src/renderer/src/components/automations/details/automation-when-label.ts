import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { Automation } from '../../../../../shared/automations/automation-definition'
import { formatAutomationNextRun } from '../automation-page-parts'
import { shownNextRunAt } from '../../../../../shared/automations/scheduling/automation-schedule-spread'

/** The label for an automation's next run. */
export function automationNextRunLabel(
  automation: Automation,
  now: number,
  t: Translate = translate,
  intlLocale?: string
): string {
  return formatAutomationNextRun(shownNextRunAt(automation.nextRunAt, now), now, t, intlLocale)
}
