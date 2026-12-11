// One scheduler tick: each automation whose time came.
import type { Automation } from '../../shared/automations/automation-definition'
import { AutomationDispatchCancelledError } from './dispatch/automation-dispatch-cancelled-error'
import { recordUnevaluableAutomation } from './dispatch/dispatch-refusal'
import { runScheduledOccurrence, type AutomationTriggerRunContext } from './automation-trigger-runs'

/** Runs what is due, in list order; a malformed one never stops the rest. */
export async function runDueAutomations(input: {
  ctx: AutomationTriggerRunContext
  now: number
  /** False once the service stops or restarts; nothing more starts. */
  isActive: () => boolean
  captureTarget: (listed: Automation) => Automation
}): Promise<void> {
  const { ctx, now } = input
  for (const automation of ctx.store.listAutomations()) {
    if (!input.isActive()) {
      break
    }
    if (
      !automation.enabled ||
      !automationIsDue(automation, now, (occurrence) =>
        ctx.store.getAutomationScheduleSpreadMs(automation, occurrence)
      )
    ) {
      continue
    }
    try {
      await runScheduledOccurrence(ctx, input.captureTarget(automation), now)
    } catch (error) {
      if (
        !(error instanceof AutomationDispatchCancelledError) &&
        input.isActive() &&
        ctx.store.listAutomations().some((current) => current.id === automation.id)
      ) {
        await recordUnevaluableAutomation({ runs: ctx.runs, automation, error })
      }
    }
  }
}

/** Only a schedule is spread: the occurrence waits its spread before it counts as due. */
export function automationIsDue(
  automation: Pick<Automation, 'nextRunAt'>,
  now: number,
  spreadMs: (occurrence: number) => number
): boolean {
  return automation.nextRunAt <= now && automation.nextRunAt + spreadMs(automation.nextRunAt) <= now
}
