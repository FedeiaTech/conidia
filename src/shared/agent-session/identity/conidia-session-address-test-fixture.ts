import { isConidiaSessionId, type ConidiaSessionId } from './conidia-session-address'

/** A literal Conidia session id for a test, checked by the same predicate production uses. */
export function testConidiaSessionId(id: string): ConidiaSessionId {
  if (!isConidiaSessionId(id)) {
    throw new Error(`Not a Conidia session id: ${id}`)
  }
  return id
}
