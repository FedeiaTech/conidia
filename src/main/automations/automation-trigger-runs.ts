import type { Automation } from '../../shared/automations/automation-definition'
import type { AutomationRun } from '../../shared/automations/history/automation-run'
import type { Store } from '../persistence/loading-store/store'
import type { AutomationRunWriter } from './run-history/run-writer'
import type { AutomationRunTargetResult } from './ownership/run-target-resolution'
import { missedBeyondGrace, recordMissedRun } from './dispatch/dispatch-refusal'
import {
  automationRunFailure,
  type AutomationRunFailure
} from '../../shared/automations/history/automation-run-failure-copy'

export type AutomationTriggerRunContext = {
  store: Pick<
    Store,
    | 'listAutomations'
    | 'listAutomationRuns'
    | 'getLatestAutomationOccurrence'
    | 'getAutomationScheduleSpreadMs'
  >
  runs: AutomationRunWriter
  /** The wait the wake gate imposed before this scheduler pass. */
  wakeGateDelayMs: number
  /** The automation's dispatch lane; the operation must not dispatch itself. */
  inLane<T>(automationId: string, operation: () => Promise<T>): Promise<T>
  describeRefusal(target: AutomationRunTargetResult): Promise<AutomationRunFailure | null>
  resolveTarget(automation: Automation): AutomationRunTargetResult
  dispatch(
    automation: Automation,
    run: AutomationRun,
    target: AutomationRunTargetResult
  ): Promise<AutomationRun>
  /** Detached so due runs start together; `afterCreate` runs first, ahead of a blocked lane. */
  launch(
    automation: Automation,
    run: AutomationRun,
    target: AutomationRunTargetResult,
    afterCreate?: () => Promise<unknown>
  ): void
}

export async function runScheduledOccurrence(
  ctx: AutomationTriggerRunContext,
  automation: Automation,
  now: number
): Promise<void> {
  const scheduledFor = ctx.store.getLatestAutomationOccurrence(automation, now)
  if (scheduledFor === null) {
    await ctx.runs.advanceNextRun(automation.id, now)
    return
  }
  if (
    missedBeyondGrace({
      automation,
      scheduledFor,
      now,
      wakeGateDelayMs: ctx.wakeGateDelayMs,
      spreadMs: ctx.store.getAutomationScheduleSpreadMs(automation, scheduledFor)
    })
  ) {
    await recordMissedRun({ runs: ctx.runs, automation, scheduledFor })
    await ctx.runs.advanceNextRun(automation.id, now)
    return
  }

  // Fold recurring refusals before creating rows so they do not evict real run history.
  const target = ctx.resolveTarget(automation)
  const refusal = await ctx.describeRefusal(target)
  // Once WSL owns the schedule, avoid churning skips on the retained local copy.
  if (refusal?.errorCode === 'wslMoveOwnedByHost') {
    await ctx.runs.advanceNextRun(automation.id, now)
    return
  }
  if (refusal && (await ctx.runs.repeatSkip(automation.id, refusal.error, scheduledFor))) {
    await ctx.runs.advanceNextRun(automation.id, now)
    return
  }

  // At most one scheduled run waits behind one still starting; later slots fold into one skip.
  if (scheduledRunQueued(ctx.store, automation.id, scheduledFor)) {
    await recordQueuedSkip(ctx.runs, automation, scheduledFor)
    await ctx.runs.advanceNextRun(automation.id, now)
    return
  }

  const run = await ctx.runs.createRun(automation, scheduledFor)
  ctx.launch(automation, run, target, () => ctx.runs.advanceNextRun(automation.id, now))
}

const EARLIER_RUN_QUEUED = automationRunFailure('earlierRunQueued')

/** Another occurrence's row already waits behind a run that is still starting. */
function scheduledRunQueued(
  store: Pick<Store, 'listAutomationRuns'>,
  automationId: string,
  scheduledFor: number
): boolean {
  const runs = store.listAutomationRuns(automationId)
  return (
    runs.some((run) => run.status === 'dispatching') &&
    runs.some(
      (run) =>
        run.status === 'pending' && run.trigger === 'scheduled' && run.scheduledFor !== scheduledFor
    )
  )
}

async function recordQueuedSkip(
  runs: AutomationRunWriter,
  automation: Automation,
  scheduledFor: number
): Promise<void> {
  if (await runs.repeatSkip(automation.id, EARLIER_RUN_QUEUED.error, scheduledFor)) {
    return
  }
  const skipped = await runs.createRun(automation, scheduledFor)
  if (skipped.status === 'pending') {
    await runs.updateRun({
      runId: skipped.id,
      status: 'skipped_unavailable',
      workspaceId: automation.workspaceId,
      ...EARLIER_RUN_QUEUED
    })
  }
}
