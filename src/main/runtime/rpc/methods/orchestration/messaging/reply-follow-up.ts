import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'
import type { MessageRow } from '../../../../orchestration/db/orchestration-records'
import type { WorkerLineage } from '../../../../orchestration/db/dispatch-context/worker-follow-up-lineage'
import { completionReportFollowUp } from '../../../../orchestration/workers/reports/report-follow-up-action'
import type { ReportFollowUpAction } from '../../../../../../shared/orchestration/mailbox/orchestration-report-follow-up'
import { resolveReplyRecipient } from './recipient-routing'
import type { TerminalAgentRecipient } from './session-recipient'
import type { ConidiaRuntimeService } from '../../../../conidia-runtime'

/** What a view prints in place of `[Reply:]`: a finished task's report offers its follow-up. */
export function replyFollowUp(
  db: OrchestrationDb,
  message: MessageRow,
  lineageCache?: Map<string, WorkerLineage>
): ReportFollowUpAction | undefined {
  return completionReportFollowUp(db, message, lineageCache)
}

/** Where a reply goes. */
export function resolveCheckedReplyRecipient(
  runtime: ConidiaRuntimeService,
  db: OrchestrationDb,
  original: MessageRow,
  replying: { terminalRecipient: TerminalAgentRecipient }
): ReturnType<typeof resolveReplyRecipient> {
  return resolveReplyRecipient({
    runtime,
    db,
    originalFrom: original.from_handle,
    originalRunId: original.run_id,
    terminalRecipient: replying.terminalRecipient
  })
}
