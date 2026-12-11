// What Conidia records about an agent automation run on the message it sends, so a chat draws the run as
// the automation's own row, never as the owner's message. Host-written; a client never sends it.
import * as z from 'zod'
import type { AutomationFacts } from '../automations/automation-facts'
import type { AutomationRunTrigger } from './history/automation-run'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export type AutomationRunMessage = {
  runId: string
  /** As saved when it ran: a wait is deleted after, and a recurring one may be edited. */
  automation: AutomationFacts
  trigger: AutomationRunTrigger
  /** When a scheduled run was due; the message's own time is when it ran. */
  scheduledFor?: number
  /** UTF-16 length of the saved prompt at the head of the sent text. */
  instructionsLength: number
}

// The facts cards read (id, name) are checked; the rest of the snapshot rides along as saved.
const AutomationFactsSchema = lazyZodSchema(() =>
  z.custom<AutomationFacts>(
    (value) =>
      typeof value === 'object' &&
      value !== null &&
      'id' in value &&
      typeof value.id === 'string' &&
      value.id.length > 0 &&
      'name' in value &&
      typeof value.name === 'string'
  )
)

export const AutomationRunMessageSchema = lazyZodSchema(() =>
  z.object({
    runId: z.string().min(1),
    automation: AutomationFactsSchema,
    trigger: z.enum(['scheduled', 'manual']),
    scheduledFor: z.number().finite().optional(),
    instructionsLength: z.number().int().nonnegative()
  })
)

/** The run a message records, read from a host of any version; anything malformed is no run. */
export function readAutomationRunMessage(value: unknown): AutomationRunMessage | undefined {
  const parsed = AutomationRunMessageSchema.safeParse(value)
  if (!parsed.success) {
    return undefined
  }
  const run: AutomationRunMessage = parsed.data
  return run
}

/** The saved prompt the sent text starts with. */
export function automationRunInstructions(text: string, run: AutomationRunMessage): string {
  return text.slice(0, run.instructionsLength)
}
