// What an automation's rows add to a saved journal, declared so strict storage keeps it.
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { storedRefusalReference } from './durable-rows/journal-storage-refusal-schema'

/** What an automation-saved card keeps of the automation. */
export const storedAutomationSaved = {
  automation: lazyZodSchema(() =>
    z.object({
      id: z.string(),
      name: z.string(),
      enabled: z.boolean(),
      nextRunAt: z.number(),
      updatedAt: z.number(),
      dtstart: z.number(),
      rrule: z.string(),
      workspaceId: z.string().nullable()
    })
  )
}

/** What a run's message or its Couldn't start card keeps: the run as delivered. */
export const storedAutomationRun = lazyZodSchema(() =>
  z.object({
    runId: z.string(),
    automation: storedAutomationSaved.automation,
    trigger: z.string(),
    scheduledFor: z.number().optional(),
    instructionsLength: z.number()
  })
)

export const storedAutomationRunNotStarted = {
  run: storedAutomationRun,
  error: lazyZodSchema(() => z.string()),
  refusal: lazyZodSchema(() => storedRefusalReference.optional()),
  text: lazyZodSchema(() => z.string()),
  at: lazyZodSchema(() => z.number())
}
