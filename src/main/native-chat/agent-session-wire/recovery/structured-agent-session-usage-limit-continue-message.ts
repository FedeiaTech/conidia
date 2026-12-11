import { randomUUID } from 'node:crypto'
import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE } from '../../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { structuredAgentSessionMessageSendMutation } from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import {
  usageLimitContinueMessageId,
  usageLimitContinueTag,
  type HostUsageLimitCut,
  type SwitchReset
} from './structured-agent-session-usage-limit-chain'

/** An automatic continue of a usage-limit cut;. */
export function usageLimitContinueMutation(input: {
  sessionId: string
  cut: Pick<HostUsageLimitCut, 'turnItemId' | 'resetsAt'> & SwitchReset
  at: number
  expectedRuntimeFence: number
}) {
  const { sessionId, cut } = input
  return structuredAgentSessionMessageSendMutation({
    sessionId,
    clientOperationId: usageLimitContinueMessageId(
      input.at,
      usageLimitContinueTag(cut),
      randomUUID().replaceAll('-', '').slice(0, 16)
    ),
    expectedRuntimeFence: input.expectedRuntimeFence,
    body: {
      kind: 'message',
      role: 'user',
      blocks: [{ type: 'text', text: NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE }]
    },
    usageLimitContinuationOfTurnItemId: cut.turnItemId,
    ...(cut.resetFromSwitch && cut.resetsAt !== undefined
      ? {
          usageLimitContinuation: {
            turnItemId: cut.turnItemId,
            resetsAt: cut.resetsAt,
            resetFromSwitch: true
          }
        }
      : {})
  })
}
