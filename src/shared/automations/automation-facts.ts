// What a client lists of an automation: never its prompt or precheck.
import type { Automation } from './automation-definition'

/** What a client lists of an automation; never its prompt or precheck. */
export type AutomationFacts = Pick<
  Automation,
  'id' | 'name' | 'enabled' | 'nextRunAt' | 'updatedAt' | 'dtstart' | 'rrule' | 'workspaceId'
>

/** What `automationFacts` reads of an automation. */
export type AutomationFactsSource = AutomationFacts

export function automationFacts(automation: AutomationFactsSource): AutomationFacts {
  const { id, name, enabled, nextRunAt, updatedAt, dtstart, rrule, workspaceId } = automation
  return { id, name, enabled, nextRunAt, updatedAt, dtstart, rrule, workspaceId }
}
