import {
  parseConidiaSessionAddress,
  type ConidiaSessionId
} from '../../../../../shared/agent-session/identity/conidia-session-address'
import { structuredWorkerConidiaSessionIdForIncarnation } from '../../terminal-authority/structured-sessions/structured-worker-identity'
import { canonicalConidiaSessionId } from './canonical-conidia-session-id'

/** Resolve structured incarnations or chat addresses to bare session ids; PTYs have none. */
export function dispatchAssigneeConidiaSessionId(assignee: {
  handle: string
  processIncarnation: string | null | undefined
}): ConidiaSessionId | null {
  const conidiaSessionId =
    structuredWorkerConidiaSessionIdForIncarnation(assignee.processIncarnation) ??
    parseConidiaSessionAddress(assignee.handle)
  return conidiaSessionId === null ? null : canonicalConidiaSessionId(conidiaSessionId)
}
