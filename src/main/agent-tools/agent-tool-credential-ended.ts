// Tells the relay an agent credential ended (removed, or its sign-in replaced or signed out), so calls
// still open through it are cut.
import { resolve } from 'node:path'

/** A credential that ended: removed, or its sign-in replaced or signed out. */
export type AgentToolCredentialEnded = { folder: string; credentialId: string }
const endedListeners = new Set<(ended: AgentToolCredentialEnded) => void>()

/** Calls `listener` after each credential ends, so open calls through it can be cut. */
export function onAgentToolCredentialEnded(
  listener: (ended: AgentToolCredentialEnded) => void
): () => void {
  endedListeners.add(listener)
  return () => endedListeners.delete(listener)
}

export function announceAgentToolCredentialsEnded(folder: string, ids: Iterable<string>): void {
  for (const credentialId of ids) {
    for (const listener of endedListeners) {
      try {
        listener({ folder: resolve(folder), credentialId })
      } catch (error) {
        console.warn('[agent-tool-credentials] an ended-credential listener failed:', error)
      }
    }
  }
}
