import { agentMessageSenderName } from '../../agent-session/journal/agent-session-message-source'
import { pairedLabelParts, selfNamedSenderName } from './sender-address-name'

/** Who sent mail from a computer paired with this one, either side of the pairing. `computer` is
 *  this computer's name for a server it pulls from, or a client's Conidia's name for itself; '' when
 *  none was named. `botName` is the sender's agent as its own Conidia named it. */
export type PairedSender = { computer: string }

/** A saved agent request's paired sender, from any shape Conidia has written: `fromPairedComputer`, or
 *  the older `fromPairedServer` (a server's agent, never named by agent) and `fromComputer` (null when
 *  unnamed). An empty or null computer is still paired, just unnamed; null when not paired. */
export function savedPairedSender(record: {
  fromPairedComputer?: string
  fromPairedServer?: string
  fromComputer?: string | null
}): PairedSender | null {
  if (typeof record.fromPairedComputer === 'string') {
    return { computer: record.fromPairedComputer }
  }
  if (typeof record.fromPairedServer === 'string') {
    return { computer: record.fromPairedServer }
  }
  if (record.fromComputer !== undefined) {
    return { computer: record.fromComputer ?? '' }
  }
  return null
}

/** That computer's agent by name on it, else the name its sender gave itself (`from`, the mail's
 *  address: "qa-gate on Build Box"), else an agent there. Never "your owner's": a paired computer
 *  may be someone else's. */
export function pairedSenderName(sender: PairedSender, from: string): string {
  const computer = sender.computer || 'another computer'
  const name = selfNamedSenderName(pairedLabelParts(from).own)
  return name ? `${name} on ${computer}` : `an agent on ${computer}`
}

/** The computer a paired Conidia's mail label names. Every Conidia labels its mail `<address> on <computer>`,
 *  and an address has no spaces, so a Conidia from before it sent a sender still says where it is from. */
export function pairedLabelComputer(label: string): string | null {
  const at = label.indexOf(' on ')
  if (at <= 0 || label.slice(0, at).includes(' ')) {
    return null
  }
  return agentMessageSenderName(label.slice(at + ' on '.length))
}
