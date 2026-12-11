import { createHash } from 'node:crypto'
import {
  ORCHESTRATION_PEER_MAIL_RUNTIME_CAPABILITY,
  ORCHESTRATION_PEER_MAIL_TYPES_RUNTIME_CAPABILITY
} from '../../../../../shared/orchestration/orchestration-runtime-capabilities'
import type {
  PeerMailMessageType,
  PeerMailRelayPayload,
  PeerMailSender
} from '../../../../../shared/rpc-contract/orchestration/orchestration-peer-mail-params'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import type { ConidiaRuntimeService } from '../../../conidia-runtime'
import type { OrchestrationDb } from '../../db/orchestration-db'
import type { PeerMailConversationRow } from '../../db/federation/peer-mail-store'
import { generateId } from '../../db/generated-id'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationWorkerServer } from '../environment-transport'

export type PeerMailRuntime = Pick<
  ConidiaRuntimeService,
  | 'getOrchestrationDb'
  | 'resolveOrchestrationWorkerServer'
  | 'callOrchestrationWorkerServer'
  | 'notifyMessageArrived'
  | 'readMachineName'
  | 'getTerminalHandleForPaneKey'
  | 'orchestrationSenderNames'
>

const NOTHING_SENT = { effectsApplied: false } as const
const RuntimeStatusCapabilities = lazyZodSchema(() =>
  z.object({ capabilities: z.array(z.string()).optional() })
)
const DELIVER_TIMEOUT_MS = 15_000
// An older server returns none; one this Conidia cannot read is dropped, since the mail is already stored.
const PeerMailDeliverResult = lazyZodSchema(() =>
  z.object({ warnings: z.array(z.unknown()).max(8).optional() })
)
const PeerMailDeliveryHeld = lazyZodSchema(() =>
  z.object({
    code: z.literal('recipient_delivery_held'),
    recipient: z.string(),
    message: z.string().max(2000)
  })
)

/** "term_9f3c on Jinwoo's Mac": who sent it, and the Conidia server it came from. */
export function peerMailSenderLabel(runtime: PeerMailRuntime, sender: string): string {
  return `${sender} on ${runtime.readMachineName()}`
}

/** Who is sending, from this Conidia's own records, for the receiving card; it grants nothing there. */
export function peerMailSender(runtime: PeerMailRuntime, address: string): PeerMailSender {
  const named = runtime.orchestrationSenderNames.sender(address)
  return {
    name: named.name,
    ...(named.agent ? { agent: named.agent } : {}),
    computer: runtime.readMachineName()
  }
}

/** A retried mutation reuses its message id, so the server stores the mail once. */
export function peerMailMessageId(
  mutation: { callerFingerprint: string; requestId: string } | undefined
): string {
  if (!mutation) {
    return generateId('msg')
  }
  const digest = createHash('sha256')
    .update(`${mutation.callerFingerprint}\0${mutation.requestId}`)
    .digest('hex')
  return `msg_${digest.slice(0, 12)}`
}

/** Refuses before any effect when the server's Conidia cannot receive mail or queue its replies. */
export async function requirePeerMailServer(
  runtime: PeerMailRuntime,
  selector: string,
  type?: z.infer<typeof PeerMailMessageType>
): Promise<OrchestrationWorkerServer> {
  const server = await runtime.resolveOrchestrationWorkerServer(selector)
  const status = RuntimeStatusCapabilities.safeParse(
    await runtime.callOrchestrationWorkerServer(
      server.environmentId,
      'status.get',
      undefined,
      DELIVER_TIMEOUT_MS,
      undefined,
      { expectedEnvironmentPairingRevision: server.pairingRevision }
    )
  )
  if (
    !status.success ||
    !status.data.capabilities?.includes(ORCHESTRATION_PEER_MAIL_RUNTIME_CAPABILITY)
  ) {
    throw new OrchestrationError(
      'server_mail_unsupported',
      `Server ${server.name} runs an older Conidia that cannot receive agent mail from another server. Update Conidia on ${server.name}, then send again. Nothing was sent.`,
      { ...NOTHING_SENT, server: server.name }
    )
  }
  if (
    type &&
    type !== 'status' &&
    type !== 'handoff' &&
    !status.data.capabilities?.includes(ORCHESTRATION_PEER_MAIL_TYPES_RUNTIME_CAPABILITY)
  ) {
    throw new OrchestrationError(
      'server_mail_unsupported',
      `Server ${server.name} runs an older Conidia that cannot receive --type ${type} agent mail. Nothing was sent. Update Conidia on ${server.name}, or send it again as --type status, which it accepts.`,
      { ...NOTHING_SENT, server: server.name }
    )
  }
  return server
}

/** The pairing credential the server knows this Conidia by; a re-pair starts new conversations under it. */
export function peerMailPairing(server: OrchestrationWorkerServer): string {
  return server.homePeerFingerprint ?? server.peerFingerprint
}

/** Hands one message to the paired server; it stores it once and delivers it with its own mail code.
 *  Returns the server's delivery hold for the receipt, as a local send reports its own. */
export async function deliverPeerMail(
  runtime: PeerMailRuntime,
  server: OrchestrationWorkerServer,
  conversation: PeerMailConversationRow,
  message: {
    id: string
    to: string
    senderLabel: string
    subject: string
    body?: string
    type?: z.infer<typeof PeerMailMessageType>
    priority?: 'normal' | 'high' | 'urgent'
    threadId?: string
    replyTo?: string
    sender: PeerMailSender
  }
): Promise<z.infer<typeof PeerMailDeliveryHeld>[]> {
  const result = await runtime.callOrchestrationWorkerServer(
    server.environmentId,
    'orchestration.peerMailDeliver',
    {
      conversationId: conversation.conversation_id,
      messageId: message.id,
      to: message.to,
      senderLabel: message.senderLabel,
      subject: message.subject,
      ...(message.body !== undefined ? { body: message.body } : {}),
      ...(message.type ? { type: message.type } : {}),
      ...(message.priority ? { priority: message.priority } : {}),
      ...(message.threadId ? { threadId: message.threadId } : {}),
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      sender: message.sender
    },
    DELIVER_TIMEOUT_MS,
    undefined,
    { expectedEnvironmentPairingRevision: server.pairingRevision }
  )
  const warnings = PeerMailDeliverResult.safeParse(result).data?.warnings ?? []
  return warnings.flatMap((warning) => PeerMailDeliveryHeld.safeParse(warning).data ?? [])
}

/** Queues one reply on a conversation a paired Conidia opened here, for it to pull. It names the
 *  message it answers, which is how the opener settles that one ask and no other. */
export function queuePeerMailReply(
  db: OrchestrationDb,
  conversationId: string,
  messageId: string,
  reply: z.infer<typeof PeerMailRelayPayload> & { replyTo: string }
): void {
  db.enqueueFederationRelay({
    dispatchId: conversationId,
    direction: 'to_home',
    kind: 'peer_mail',
    messageId,
    payload: JSON.stringify(reply)
  })
}

/** A word to the opener about a request still open (its chat's agent never started for it):
 *  plain mail that names no request and no thread, so neither side reads it as an answer or as the
 *  notice that ends it; an older Conidia stores it the same way. */
export function queuePeerMailNotice(
  db: OrchestrationDb,
  conversationId: string,
  messageId: string,
  notice: Pick<
    z.infer<typeof PeerMailRelayPayload>,
    'senderLabel' | 'fromAddress' | 'subject' | 'body' | 'sender'
  >
): void {
  const payload: z.infer<typeof PeerMailRelayPayload> = { ...notice, threadId: null }
  db.enqueueFederationRelay({
    dispatchId: conversationId,
    direction: 'to_home',
    kind: 'peer_mail',
    messageId,
    payload: JSON.stringify(payload)
  })
}

/** Where a pulled reply lands: the opener's current mailbox, following a terminal's remint by pane. */
export function peerMailLocalRecipient(
  runtime: PeerMailRuntime,
  conversation: PeerMailConversationRow
): string {
  const party = conversation.local_party ?? ''
  const reminted = conversation.local_pane_key
    ? runtime.getTerminalHandleForPaneKey(conversation.local_pane_key)
    : null
  return reminted ?? party
}
