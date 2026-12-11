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
  structuredMailMessage,
  withMailRule,
  type StructuredMailProvenanceCache,
  type StructuredMailSourceResult
} from './structured-mail-source'

/** One member of a folded card: the message and what its own card would have carried. */
export type StructuredMailBatchMember = {
  message: MessageRow
  followUp: ReportFollowUpAction | undefined
}

type StructuredMailBatchContext = {
  db: OrchestrationDb
  mailboxHandle: string
  dispatchId: string | null
  cliCommand: OrchestrationCliCommand
  senderSnapshot: SenderSnapshotResolver
  sessionId?: string
  provenanceCache?: StructuredMailProvenanceCache
  onSplitSources?: (sources: Map<string, StructuredMailSourceResult>) => void
}

/** Several orchestration messages as one chat message, so they take one turn: each whole, oldest
 *  first. Null when they are better sent one by one: images, a conversation note, or too large. */
export function structuredMailBatchMessage(
  input: StructuredMailBatchContext & {
    members: readonly StructuredMailBatchMember[]
  }
): AgentJournalMessageItem | null {
  const { members } = input
  const batchSource = structuredMailBatchSource({
    ...input,
    batch: members.map(({ message }) => message)
  })
  const { from } = batchSource
  let text = `[Conidia: ${members.length} messages, oldest first; a later message from the same sender may supersede an earlier one.]`
  const contents = members.map(({ message, followUp }) => {
    const formatted = formatMessageBannerWithContent(message, {
      cliCommand: input.cliCommand,
      followUp,
      peerMail: input.db
    })
    const offset = text.length + 2
    text = `${text}\n\n${formatted.text}`
    const shift = (range: readonly [number, number] | undefined) =>
      range && ([range[0] + offset, range[1] + offset] as const)
    const { subject, body, payload } = formatted.content
    return {
      subject: shift(subject)!,
      ...(body ? { body: shift(body) } : {}),
      ...(payload ? { payload: shift(payload) } : {})
    }
  })
  // The fullest note that fits; item mail never folds, so the first member's sender stands for all.
  const blocks = withMailRule(text).find((noted) => !structuredAgentSessionBlocksTooLarge(noted))
  if (!blocks) {
    input.onSplitSources?.(batchSource.memberSources())
    return null
  }
  return {
    kind: 'message',
    role: 'user',
    blocks,
    from: {
      ...from,
      orchestration: {
        ...from.orchestration,
        messages: from.orchestration.messages.map((message, index) => ({
          ...message,
          content: contents[index]
        }))
      }
    }
  }
}

/** Several messages already offered whole, whose send is in doubt: one card that names them and says
 *  to read them with `check`, never their content again. Null when their conversation routing differs
 *  or the pointer card exceeds a chat message's size limit. */
export function structuredMailPointerBatchMessage(
  input: StructuredMailBatchContext & {
    members: readonly MessageRow[]
  }
): AgentJournalMessageItem | null {
  const { members } = input
  const batchSource = structuredMailBatchSource({ ...input, batch: [...members] })
  const { from } = batchSource
  const text = formatMessagePointer(
    members.length,
    input.mailboxHandle,
    input.cliCommand,
    undefined,
    undefined,
    members.map((message) => message.id)
  ).trim()
  const blocks = [{ type: 'text' as const, text }]
  if (structuredAgentSessionBlocksTooLarge(blocks)) {
    input.onSplitSources?.(batchSource.memberSources())
    return null
  }
  return {
    kind: 'message',
    role: 'user',
    blocks,
    from
  }
}

/** A card's body for its messages, and whether it carries them whole. `offered`: the message was
 *  offered whole under another send, so it is only pointed at. Null when they go one by one. */
export function structuredMailCardBody(
  input: Omit<Parameters<typeof structuredMailBatchMessage>[0], 'members' | 'onSplitSources'> & {
    members: readonly (StructuredMailBatchMember & { offered: boolean })[]
    precomputedFrom?: StructuredMailSourceResult
  }
): {
  body: AgentJournalMessageItem | null
  whole: boolean
  splitSources?: Map<string, StructuredMailSourceResult>
} {
  const { members } = input
  if (members.length === 1) {
    const [only] = members
    return structuredMailMessage({
      ...input,
      ...only!,
      allowWhole: !only!.offered,
      precomputedFrom: input.precomputedFrom
    })
  }
  let splitSources: Map<string, StructuredMailSourceResult> | undefined
  const withSplit = {
    ...input,
    onSplitSources: (sources: Map<string, StructuredMailSourceResult>) => {
      splitSources = sources
    }
  }
  if (members.every((member) => member.offered)) {
    const messages = members.map((member) => member.message)
    return {
      body: structuredMailPointerBatchMessage({ ...withSplit, members: messages }),
      whole: false,
      ...(splitSources ? { splitSources } : {})
    }
  }
  return {
    body: members.some((member) => member.offered) ? null : structuredMailBatchMessage(withSplit),
    whole: true,
    ...(splitSources ? { splitSources } : {})
  }
}
