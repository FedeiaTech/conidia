import { AGENT_STATUS_RULE } from '../../../../../shared/orchestration/mailbox/agent-status-rule'
import type { AgentJournalMessageItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { MessageRow } from '../../db/orchestration-records'
import type { OrchestrationDb } from '../../db/orchestration-db'
import type { SenderSnapshotResolver } from '../senders/agent-message-sender'
import type { OrchestrationCliCommand } from '../../workers/launch/orchestration-cli-command'
import type { ReportFollowUpAction } from '../../../../../shared/orchestration/mailbox/orchestration-report-follow-up'
import {
  formatMessageBannerWithContent,
  formatMessagePointer
} from '../formatting/message-formatting'
import { structuredAgentSessionBlocksTooLarge } from '../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-message-params'
import {
  structuredMailBatchSource,
  structuredMailSource,
  type MailSourceMessage,
  type StructuredMailProvenanceCache,
  type StructuredMailSourceInput,
  type StructuredMailSourceResult
} from './structured-mail-sender-source'

export {
  structuredMailBatchSource,
  structuredMailSource,
  type MailSourceMessage,
  type StructuredMailProvenanceCache,
  type StructuredMailSourceInput,
  type StructuredMailSourceResult
}

/** One orchestration message as one chat message: the whole message, with who it is from.
 *  `whole` is false when it would exceed a chat message's limit; that one then points at `check`
 *  and stays unread there. */
export function structuredMailMessage(input: {
  db: OrchestrationDb
  mailboxHandle: string
  dispatchId: string | null
  message: MessageRow
  /** False forces a pointer card even when the message fits, e.g. after an in-doubt whole send. */
  allowWhole?: boolean
  cliCommand: OrchestrationCliCommand
  senderSnapshot: SenderSnapshotResolver
  followUp: ReportFollowUpAction | undefined
  /** The chat reading it. */
  sessionId?: string
  provenanceCache?: StructuredMailProvenanceCache
  precomputedFrom?: StructuredMailSourceResult
}): { body: AgentJournalMessageItem; whole: boolean } {
  const from = input.precomputedFrom ?? structuredMailSource({ ...input, batch: [input.message] })
  if (input.allowWhole !== false) {
    const formatting = {
      cliCommand: input.cliCommand,
      followUp: input.followUp,
      peerMail: input.db
    }
    const formatted = formatMessageBannerWithContent(input.message, formatting)
    const whole = [{ type: 'text' as const, text: formatted.text }]
    // Whole or not is decided without the mail rule; one that won't fit is left off.
    if (!structuredAgentSessionBlocksTooLarge(whole)) {
      // The reply rule is dropped first, so a long mail keeps the line saying where its answer goes.
      const noted = withMailRule(formatted.text).find(
        (blocks) => !structuredAgentSessionBlocksTooLarge(blocks)
      )
      return {
        body: {
          kind: 'message',
          role: 'user',
          blocks: [...(noted ?? whole)],
          from: {
            ...from,
            orchestration: {
              ...from.orchestration,
              messages: from.orchestration.messages.map((message) => ({
                ...message,
                content: formatted.content
              }))
            }
          }
        },
        whole: true
      }
    }
  }
  const pointer = formatMessagePointer(
    1,
    input.mailboxHandle,
    input.cliCommand,
    undefined,
    undefined,
    [input.message.id]
  ).trim()
  return {
    body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: pointer }], from },
    whole: false
  }
}

/** Peer agent mail carries the agent status and mail rule. Returns the fullest note first, then one
 *  without the rule, for a mail too long to carry it. */
export function withMailRule(text: string): { type: 'text'; text: string }[][] {
  const rule = `[Agent mail. ${AGENT_STATUS_RULE}]`
  return [
    [
      {
        type: 'text',
        text: `${text}

${rule}`
      }
    ],
    [{ type: 'text', text }]
  ]
}
