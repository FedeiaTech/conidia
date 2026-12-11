import { agentMessageSenderName } from '../../../../../shared/agent-session/journal/agent-session-message-source'
import type { PeerMailSender } from '../../../../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'

/** The card's sender for mail from a paired Conidia, kept on the message: its label is the party, named by
 *  what that Conidia sent. Display only; the sender's fields grant nothing here. */
export function peerMailSenderSnapshot(
  label: string,
  sender: PeerMailSender | undefined
): string | undefined {
  if (!sender) {
    return undefined
  }
  const host = agentMessageSenderName(sender.computer)
  return JSON.stringify({
    version: 1,
    sender: {
      party: { address: label, terminalHandle: null, conidiaSessionId: null },
      name: agentMessageSenderName(sender.name ?? label),
      ...(sender.agent ? { agent: sender.agent } : {}),
      ...(host ? { host } : {})
    }
  })
}
