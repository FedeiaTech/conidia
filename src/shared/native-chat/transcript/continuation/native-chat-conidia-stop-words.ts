import type { AgentSessionConidiaStopCause } from '../../../agent-session/lifecycle/stopping/agent-session-conidia-stop'
import { joinSentences } from '../../../text/sentence-joining'

/** English pieces; desktop translates each with the same fallback, the phone keeps English. */
export const NATIVE_CHAT_CONIDIA_STOP_COPY = {
  update: 'Conidia on {{machine}} restarted for an update while this response was in progress.',
  quit: 'Conidia on {{machine}} was closed while this response was in progress.',
  crash: 'Conidia on {{machine}} stopped unexpectedly while this response was in progress.',
  reboot: '{{machine}} restarted while this response was in progress.',
  rebootUnnamed: 'The remote server restarted while this response was in progress.',
  // A remote graceful stop is a server stop or a shared desktop's quit; "stopped" is true of both.
  remote: 'Conidia on {{machine}} stopped while this response was in progress.',
  canContinue: 'You can continue in this conversation.',
  unnamedServer: 'the remote server'
} as const

export type NativeChatConidiaStopCopyId = keyof typeof NATIVE_CHAT_CONIDIA_STOP_COPY
export type NativeChatConidiaStopSay = (id: NativeChatConidiaStopCopyId, machine?: string) => string

export const sayNativeChatConidiaStopEnglish: NativeChatConidiaStopSay = (id, machine) =>
  machine === undefined
    ? NATIVE_CHAT_CONIDIA_STOP_COPY[id]
    : NATIVE_CHAT_CONIDIA_STOP_COPY[id].replace('{{machine}}', () => machine)

/** Base wording on host continuation support so the sentence stays stable as the button changes. */
export function nativeChatConidiaStopRowText(
  cause: AgentSessionConidiaStopCause,
  machine: string,
  options: { continueAvailable: boolean; remoteHost: boolean },
  say: NativeChatConidiaStopSay = sayNativeChatConidiaStopEnglish
): string {
  // The unnamed server's words fit after "Conidia on", not at a sentence's start.
  const unnamedReboot = cause === 'reboot' && machine === say('unnamedServer')
  const stopped = unnamedReboot
    ? say('rebootUnnamed')
    : say(cause === 'quit' && options.remoteHost ? 'remote' : cause, machine)
  return options.continueAvailable ? stopped : joinSentences([stopped, say('canContinue')])
}
