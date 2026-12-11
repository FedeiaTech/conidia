// Journal items about automations: a saved automation and a run that couldn't start.

import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const AutomationRef = lazyZodSchema(() => z.object({ id: z.string().min(1), name: z.string() }))

/** Appended after the shared item bodies; storage reads the known bodies by position. */
export const AUTOMATION_JOURNAL_ITEM_BODIES = [
  lazyZodSchema(() =>
    z.object({
      kind: z.literal('automation-saved'),
      // Open like `sentAs`: a change a newer host writes still draws as a saved automation.
      change: z.string().min(1),
      automation: AutomationRef
    })
  ),
  lazyZodSchema(() =>
    z.object({
      kind: z.literal('automation-run-not-started'),
      run: z.object({ runId: z.string().min(1), automation: AutomationRef }),
      error: z.string(),
      // Read against its code where it is drawn; a newer host's refusal reads as none.
      refusal: z.unknown().optional(),
      text: z.string(),
      at: z.number().finite()
    })
  )
] as const
