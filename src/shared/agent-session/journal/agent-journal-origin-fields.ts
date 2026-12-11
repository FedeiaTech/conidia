import type { TookOverNotice } from '../../native-chat/took-over-notice'
import type { AutomationRunMessage } from '../../automations/automation-run-message'

/** What Conidia writes on a message it delivers itself. */
export type AgentJournalOriginFields = {
  /** `took-over` is Conidia's turn handing the agent a workspace, drawn from `tookOver`.
   *  `automation-run` is an automation's run, drawn from `automationRun` as the automation's row.
   *  Host-written, like `from`. */
  origin?: 'took-over' | 'automation-run'
  /** Beside `automation-run`: the run as delivered. Host-written, never sent to the agent. */
  automationRun?: AutomationRunMessage
  /** Beside `took-over`: the workspace and the owner's goal, for the chat's divider. Host-written. */
  tookOver?: TookOverNotice
}
