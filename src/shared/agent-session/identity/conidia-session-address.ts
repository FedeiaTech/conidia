import { isAgentSessionId } from '../lifecycle/agent-session-record'
import { isTerminalHandle } from '../../terminal/terminal-handle-prefix'
import { CONIDIA_SESSION_ADDRESS_PREFIX } from './conidia-session-address-prefix'

/** Conidia-minted structured session identity (record id/CONIDIA_AGENT_SESSION_ID), never provider identity. Orchestration stores bare lineage-root ids after /clear,
 * not live replacement ids; derive mail spelling conidia_session_id:<id> alongside run:/dispatch: addresses.
 * Resolve execution location from records. PTYs have no id today; never use pane keys because later agents inherit panes. */

declare const conidiaSessionIdBrand: unique symbol
declare const conidiaSessionAddressBrand: unique symbol

/** A bare Conidia session id; only `isConidiaSessionId` and `parseConidiaSessionAddress` produce one. */
export type ConidiaSessionId = string & { readonly [conidiaSessionIdBrand]: true }
/** An `conidia_session_id:<id>` mail address; only `formatConidiaSessionAddress` produces one. */
export type ConidiaSessionAddress = string & { readonly [conidiaSessionAddressBrand]: true }

export function isConidiaSessionId(id: string): id is ConidiaSessionId {
  return isAgentSessionId(id) && !isTerminalHandle(id)
}

/** A plain random UUID; the agent is on the record, never in the ID. */
export function createConidiaSessionId(randomUuid: () => string): ConidiaSessionId {
  const id = randomUuid()
  // Always true for a UUID; the check brands the id without a type assertion.
  if (!isConidiaSessionId(id)) {
    throw new Error(`Not a Conidia session id: ${id}`)
  }
  return id
}

export function formatConidiaSessionAddress(conidiaSessionId: ConidiaSessionId): ConidiaSessionAddress {
  const address = `${CONIDIA_SESSION_ADDRESS_PREFIX}${conidiaSessionId}`
  // Always true for a checked id; the check brands the address without a type assertion.
  if (!isConidiaSessionAddress(address)) {
    throw new Error(`Not a Conidia session id: ${conidiaSessionId}`)
  }
  return address
}

/** The bare Conidia session id of an `conidia_session_id:<id>` address; anything else reads as null. */
export function parseConidiaSessionAddress(address: string | null | undefined): ConidiaSessionId | null {
  if (!address?.startsWith(CONIDIA_SESSION_ADDRESS_PREFIX)) {
    return null
  }
  const id = address.slice(CONIDIA_SESSION_ADDRESS_PREFIX.length)
  return isConidiaSessionId(id) ? id : null
}

function isConidiaSessionAddress(address: string): address is ConidiaSessionAddress {
  return parseConidiaSessionAddress(address) !== null
}
