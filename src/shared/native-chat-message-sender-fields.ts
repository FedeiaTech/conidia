import type { AgentJournalRenderItem } from './agent-session/journal/agent-session-journal-types'
import { readAgentMessageSource } from './agent-session/journal/agent-session-message-source'
import { otherPersonTypistOf } from './agent-session/journal/agent-journal-typed-by'
import { readTookOverNotice } from './native-chat/took-over-notice'
import type { NativeChatMessage } from './native-chat/native-chat-types'
import { readAutomationRunMessage } from './automations/automation-run-message'

/** Who sent a user-role message other than the person typing it here: another agent (`from`),
 *  an automation's run
 *  (`automationRun`), or another person on their paired computer (`typedByOther`). Each is read
 *  from a host of any version, and only beside its origin. */
export function nativeChatMessageSenderFields(
  body: AgentJournalRenderItem['body'],
  role: NativeChatMessage['role']
): Pick<
  NativeChatMessage,
  'from' | 'typedByOther' | 'conidiaNotice' | 'tookOver' | 'automationRun'
> {
  if (body.kind !== 'message' || role !== 'user') {
    return {}
  }
  // A malformed run draws as the message it always was.
  const automationRun =
    body.origin === 'automation-run' ? readAutomationRunMessage(body.automationRun) : undefined
  if (automationRun) {
    return { automationRun }
  }
  if (body.origin === 'took-over') {
    const tookOver = readTookOverNotice(body.tookOver)
    return { conidiaNotice: 'took-over', ...(tookOver ? { tookOver } : {}) }
  }
  const from = readAgentMessageSource(body.from)
  const typedByOther = from ? undefined : otherPersonTypistOf(body.typedBy)
  return {
    ...(from ? { from } : {}),
    ...(typedByOther ? { typedByOther } : {})
  }
}
