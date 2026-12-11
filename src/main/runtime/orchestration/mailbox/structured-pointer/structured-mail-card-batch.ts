import type { MessageRow } from '../../db/orchestration-records'
import type { OrchestrationDb } from '../../db/orchestration-db'
import type { SenderSnapshotResolver } from '../senders/agent-message-sender'
import type { OrchestrationMessageWaiter } from '../terminal-pointer/mailbox-pointer-eligibility'
import type { StructuredMailAdmissionCache } from './structured-mail-admission-cache'
import type { StructuredPointerTarget } from './structured-mailbox-pointer-delivery'
import {
  admitStructuredMailCard,
  type StructuredMailAdmitStep,
  type StructuredMailCardAdmission
} from './structured-mail-card-admission'

/** A pass's selected mail, oldest first. Each card goes as soon as its first message is ready, as
 *  one card per message did; into a chat that card would start a turn in, it carries the following
 *  messages that are ready too. A working or held chat gets one card per message, as before: a
 *  working chat takes each in at its next step, and a held chat's cards keep their queue places. */
export async function admitStructuredMailBatch<TWaiter extends OrchestrationMessageWaiter>(
  ctx: StructuredMailCardAdmission<TWaiter>,
  db: OrchestrationDb,
  mailboxHandle: string,
  target: StructuredPointerTarget,
  batch: readonly MessageRow[],
  senderSnapshot: SenderSnapshotResolver,
  /** Whether a send would start a turn now; asked before the first card waits or folds. */
  idle: () => Promise<boolean>,
  /** Whether the chat still owns the mailbox: a takeover leaves the rest to the next pass. */
  owned: () => boolean
): Promise<StructuredMailAdmitStep> {
  const admissionCache: StructuredMailAdmissionCache = { provenance: new Map() }
  const admit = (members: MessageRow[]) =>
    admitStructuredMailCard(ctx, db, mailboxHandle, target, members, senderSnapshot, admissionCache)
  // Only the first card can start a turn: the cards after it go one per message.
  let first = true
  for (let at = 0; at < batch.length;) {
    const head = batch[at]!
    if (!owned()) {
      return 'next'
    }
    // Only into a chat this card would start a turn in; a working chat never waits to fold.
    const fold = first && at + 1 < batch.length && (await idle().catch(() => false))
    let end = at + 1
    // Mail already offered whole is only pointed at: it folds with its own kind.
    const offered = (message: MessageRow) => message.whole_offer_operation_id != null
    while (fold && end < batch.length && offered(batch[end]!) === offered(head)) {
      end++
    }
    const card = batch.slice(at, end)
    first = false
    at += card.length
    let step = await admit(card)
    if (step === 'split') {
      try {
        for (const message of card) {
          if (!owned()) {
            return 'next'
          }
          step = await admit([message])
          if (step === 'park') {
            break
          }
        }
      } finally {
        admissionCache.split = undefined
      }
    }
    if (step === 'park') {
      return step
    }
  }
  return 'next'
}
