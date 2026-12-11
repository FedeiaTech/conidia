import {
  cancelAgentToolSignInAttempt,
  finishAgentToolSignInAttempt,
  startAgentToolSignInAttempt,
  waitAgentToolSignInAttempt
} from '../../../agent-tools/tool-oauth/agent-tool-sign-in-attempts'
// mcpServers.signIn.* and signOut: Conidia's own sign-in to a server in the host's list, run on the
// host for the device that asks; only that device may wait on, finish or cancel it.
import type { AgentToolSignInAttemptView } from '../../../../shared/agent-tool-sign-in'
import {
  McpServerSignInFinish,
  McpServerSignInFlow,
  McpServerSignInStart,
  McpServerSignInWait,
  McpServerTarget
} from '../../../../shared/rpc-contract/mcp-servers-params'
import {
  mcpServerSignInKey,
  noSignIn,
  signOutMcpServer
} from '../../../mcp-servers/mcp-host-list-sign-in'
import { rpcCallerOperationKey } from '../callers/rpc-caller-identity'
import { defineMethod, type RpcContext } from '../core'
import { AgentToolSignInError } from '../../../agent-tools/tool-oauth/agent-tool-oauth'
import { agentToolSignInMessage } from '../../../agent-tools/tool-oauth/agent-tool-owned-sign-in'
import { changed, onHost } from './mcp-servers'

/** The device asking, by the identity its connection proved; only it may wait on, finish or cancel. */
function signInOwner(context: RpcContext): string {
  if (!context.caller) {
    throw new Error('This client can’t sign in to servers on this computer.')
  }
  return rpcCallerOperationKey(context.caller)
}

/** Fixed copy for a sign-in failure; never provider text. */
async function inHostWords<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    throw error instanceof AgentToolSignInError
      ? new Error(agentToolSignInMessage(error.code))
      : error
  }
}

export const MCP_SERVER_SIGN_IN_METHODS = [
  defineMethod({
    name: 'mcpServers.signIn.start',
    permission: 'workspace',
    params: McpServerSignInStart,
    handler: (params, context): Promise<AgentToolSignInAttemptView> =>
      onHost(context, async () => {
        const owner = signInOwner(context)
        return inHostWords(async () => {
          const key = await mcpServerSignInKey(params.id, undefined, { signal: context.signal })
          if (!key) {
            throw noSignIn()
          }
          return startAgentToolSignInAttempt(owner, key, params.mode)
        })
      })
  }),
  defineMethod({
    name: 'mcpServers.signOut',
    permission: 'workspace',
    params: McpServerTarget,
    handler: (params, context) =>
      // Sign-in state changes notify clients and advance epoch through `onMcpHostListSignInChanged`.
      onHost(context, async () => changed(await signOutMcpServer(params.id)))
  }),
  defineMethod({
    name: 'mcpServers.signIn.wait',
    permission: 'workspace',
    params: McpServerSignInWait,
    handler: (params, context) =>
      onHost(context, () =>
        waitAgentToolSignInAttempt(
          signInOwner(context),
          params.flowId,
          params.afterRevision,
          context.signal
        )
      )
  }),
  defineMethod({
    name: 'mcpServers.signIn.finish',
    permission: 'workspace',
    params: McpServerSignInFinish,
    handler: (params, context) =>
      onHost(context, async () => {
        const owner = signInOwner(context)
        return inHostWords(() => finishAgentToolSignInAttempt(owner, params.flowId, params.query))
      })
  }),
  defineMethod({
    name: 'mcpServers.signIn.cancel',
    permission: 'workspace',
    params: McpServerSignInFlow,
    handler: (params, context) =>
      onHost(context, async () => cancelAgentToolSignInAttempt(signInOwner(context), params.flowId))
  })
]
