// What may ride ahead of a person's words: only a words-only, turn-opening message carries it.

import type {
  AgentJournalMessageItem,
  AgentJournalSubmission
} from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalTurnScope } from '../../../shared/agent-session/journal/agent-session-journal-turn-scope'
import {
  agentSessionSendCarriesStoppedHistory,
  agentSessionSendDeliversStoppedHistory,
  messageWords
} from '../../../shared/agent-session/lifecycle/stopping/agent-session-stopped-history'

/** Only a person's words-only, turn-opening message carries anything ahead of its words. */
export function sendCarriesRideAlong(
  turnScope: AgentJournalTurnScope,
  submission: AgentJournalSubmission,
  body: AgentJournalMessageItem
): boolean {
  return (
    turnScope.kind === 'thread' &&
    agentSessionSendDeliversStoppedHistory(submission, body) &&
    agentSessionSendCarriesStoppedHistory(body)
  )
}

/** A words-only send with `parts` ahead of its words, each on its own paragraph. */
export function withRideAlong(
  body: AgentJournalMessageItem,
  parts: readonly string[]
): AgentJournalMessageItem {
  if (parts.length === 0) {
    return body
  }
  return { ...body, blocks: [{ type: 'text', text: [...parts, messageWords(body)].join('\n\n') }] }
}
