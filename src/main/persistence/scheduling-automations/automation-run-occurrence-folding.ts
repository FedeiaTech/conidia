import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import type { PersistedState } from '../../../shared/conidia-profiles/persisted-state-types'
import type { AutomationRunOperations } from './automation-run-operations'

export function touchAutomation(state: PersistedState, automationId: string, now: number): void {
  if (!state.automations.some((entry) => entry.id === automationId)) {
    return
  }
  state.automations = state.automations.map((entry) =>
    entry.id === automationId ? { ...entry, lastRunAt: now, updatedAt: now } : entry
  )
}

// A repeat is the same occurrence.
export function foldOccurrence(
  operations: AutomationRunOperations,
  run: AutomationRun,
  occurredAt: number
): AutomationRun {
  if ((run.lastOccurrenceAt ?? run.scheduledFor) === occurredAt) {
    return run
  }
  const counted: AutomationRun = {
    ...run,
    occurrenceCount: (run.occurrenceCount ?? 1) + 1,
    // A late event is counted but never moves the latest occurrence back.
    lastOccurrenceAt: Math.max(run.lastOccurrenceAt ?? run.scheduledFor, occurredAt)
  }
  const updated = counted
  const previousRuns = operations.state.automationRuns
  let replacedCount = 0
  // Replace the array to invalidate identity-keyed list projections.
  const nextRuns = previousRuns.map((entry) =>
    entry.id === run.id ? ((replacedCount += 1), updated) : entry
  )
  operations.state.automationRuns = nextRuns
  operations.recordAutomationRunsDelta?.(
    replacedCount === 1 ? { updates: [updated] } : null,
    previousRuns,
    nextRuns
  )
  touchAutomation(operations.state, run.automationId, Date.now())
  operations.flush()
  return updated
}
