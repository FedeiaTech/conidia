import type { ConidiaRuntimeService } from '../../../../conidia-runtime'
import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'
import type {
  MailSourceMessage,
  StructuredMailProvenanceCache
} from '../../../../orchestration/mailbox/structured-mail/structured-mail-source'

export type CheckMailAudience = 'conversation' | 'conidia'

export type AudienceMetaRow = MailSourceMessage & { sequence: number }

// Lightweight metadata columns only: never copy `body` or `subject` while classifying audience.
export const AUDIENCE_META_COLUMNS =
  'id, sequence, from_handle, run_id, type, payload, answer_sender_snapshot, created_at, thread_id'

/** Audience scope for unread mail checks: no chat is bound to an external conversation, so none applies. */
export function resolveCheckMailAudience(
  _runtime: ConidiaRuntimeService,
  _sessionId: string | undefined
): CheckMailAudience | null {
  return null
}

export function classifyAudienceBatch(args: {
  db: OrchestrationDb
  mailboxHandle: string
  sessionId: string
  senderSnapshot: ReturnType<ConidiaRuntimeService['orchestrationSenderNames']['snapshotReader']>
  provenanceCache: StructuredMailProvenanceCache
  messages: readonly MailSourceMessage[]
}): Map<string, boolean> {
  const result = new Map<string, boolean>()
  if (args.messages.length === 0) {
    return result
  }
  for (const message of args.messages) {
    result.set(message.id, false)
  }
  return result
}
