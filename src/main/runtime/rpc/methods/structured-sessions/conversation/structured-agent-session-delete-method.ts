import { ownerOnly } from '../../owner-only'
import { defineLayoutWriteMethod } from '../../../layout-write-method'
import { OptionsParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-params'
import { deleteConidiaChat } from '../../../../../native-chat/chat-deletion/conidia-chat-delete'
import { requireStructuredCapability } from '../creation/structured-agent-session-gate'

export const STRUCTURED_AGENT_SESSION_DELETE_METHOD = defineLayoutWriteMethod({
  // Deletes the chat for good on this host: its records, journal and tabs; the agent's transcript stays.
  name: 'agentSession.delete',
  permission: 'workspace',
  params: OptionsParams,
  handler: async (params, ctx) => {
    requireStructuredCapability(ctx)
    ownerOnly(ctx, 'Only the owner deletes chats, in Conidia.')
    return deleteConidiaChat(ctx.runtime, params.sessionId)
  }
})
