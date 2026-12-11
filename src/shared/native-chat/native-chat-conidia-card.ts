import type { NativeChatMessage } from './native-chat-types'

/** A card Conidia drew into the transcript (a started worker, a saved automation): drawn even with no
 *  prose, kept when its turn folds, and never the agent speaking. */
export function isNativeChatConidiaCard(message: NativeChatMessage): boolean {
  return (
    message.agentStart === true ||
    message.automationSaved !== undefined ||
    message.automationRunNotStarted !== undefined ||
    message.conidiaNotice !== undefined
  )
}
