import type {
  AgentJournalAgentHandoffItem,
  AgentJournalAgentStartItem as PublicAgentStartItem
} from './agent-session/journal/agent-journal-creation-facts'
import type { AgentType } from './agent-status/contracts/agent-status-types'
import type { AutomationFacts } from './automations/automation-facts'
import type { AutomationRunMessage } from './automations/automation-run-message'
import type { AgentSessionRefusalReference } from './agent-session/failures/agent-session-wire-refusals'

export type { AgentJournalAgentHandoffItem }

/** Display-only creation fact; survives removal of the orchestration Task and Dispatch. */
export type AgentJournalAgentStartItem = PublicAgentStartItem & {
  /** Read only from earlier agent builds; the worker sender now carries its agent. */
  agent?: AgentType
}

/** Display-only: this chat's agent created or edited an automation; what it saved, never its prompt. */
export type AgentJournalAutomationSavedItem = {
  kind: 'automation-saved'
  change: 'created' | 'updated'
  automation: AutomationFacts
}

/** Display-only: an automation run whose send failed, so no message took it. Kept in the chat it
 *  was meant for (else the agent's Chat) with what was going to be sent, for Send again. */
export type AgentJournalAutomationRunNotStartedItem = {
  kind: 'automation-run-not-started'
  run: AutomationRunMessage
  /** The send's own error, verbatim. */
  error: string
  /** Why its chat was refused, so each reader words it from its side; older readers show `error`. */
  refusal?: AgentSessionRefusalReference
  text: string
  at: number
}

/** The card as a chat draws it: `sentAgain` once a later message in that chat carries its run. */
export type AutomationRunNotStartedRow = Omit<AgentJournalAutomationRunNotStartedItem, 'kind'> & {
  sentAgain?: true
}

/** A card Conidia writes into a chat's transcript when the chat's agent does something through Conidia. */
export type AgentJournalConidiaCardItem =
  | AgentJournalAgentStartItem
  | AgentJournalAgentHandoffItem
  | AgentJournalAutomationSavedItem
  | AgentJournalAutomationRunNotStartedItem
