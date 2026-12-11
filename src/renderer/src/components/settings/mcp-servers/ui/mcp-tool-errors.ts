import { translate } from '@/i18n/i18n'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { isMcpServerTypedFailureCode } from '../../../../../../shared/mcp-servers/mcp-servers'

/** A pasted address or command the sign-in or editor refused, worded for people. */
export class McpToolPasteRefused extends Error {}

/** The host's own words for a refused server change (a taken name, a wrong address), else a generic line. */
export function mcpToolErrorMessage(error: unknown): string {
  if (error instanceof McpToolPasteRefused) {
    return error.message
  }
  if (
    error instanceof RuntimeRpcCallError &&
    (error.code === 'runtime_error' || isMcpServerTypedFailureCode(error.code)) &&
    error.message
  ) {
    return error.message
  }
  return translate('settings.mcpServers.errors.generic', 'Something went wrong. Try again.')
}
