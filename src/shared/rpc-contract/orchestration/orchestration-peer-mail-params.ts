import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { OptionalFiniteNumber, OptionalString, requiredString } from '../rpc-param-primitives'

export const PeerMailMessageType = lazyZodSchema(() =>
  z.enum(['status', 'handoff', 'question', 'dispatch', 'merge_ready'])
)

const LINE = lazyZodSchema(() => z.string().max(500))

/** The most agents a paired computer names on a pull as ones this Conidia's agents may ask. */
export const PAIRED_CLIENT_BOTS_MAX = 100

/** Who sent peer mail, from the sending Conidia's own records; the receiver shows it beside `senderLabel`. */
export const PeerMailSender = lazyZodSchema(() =>
  z.object({
    name: LINE.nullable(),
    agent: z.string().min(1).max(64).optional(),
    /** The sending Conidia's computer name. */
    computer: LINE
  })
)
export type PeerMailSender = z.infer<typeof PeerMailSender>

/** Agent mail one Conidia carries to an agent on a paired Conidia, inside a conversation the sender's Conidia opened. */
export const PeerMailDeliverParams = lazyZodSchema(() =>
  z.object({
    conversationId: requiredString('Missing conversation ID'),
    messageId: requiredString('Missing message ID'),
    to: requiredString('Missing --to'),
    senderLabel: requiredString('Missing sender label'),
    subject: requiredString('Missing --subject'),
    body: OptionalString,
    type: PeerMailMessageType.optional(),
    priority: z.enum(['normal', 'high', 'urgent']).optional(),
    threadId: OptionalString,
    /** The message this replies to; an older Conidia omits it. */
    replyTo: OptionalString,
    sender: PeerMailSender.optional()
  })
)

/** The opening Conidia pulls replies queued for its conversations; waits up to waitMs for one. */
export const PeerMailPullParams = lazyZodSchema(() =>
  z.object({
    waitMs: OptionalFiniteNumber,
    /** Conversations it could not read and is waiting to retry: their items neither return nor end the wait. */
    holdBack: z.array(z.string()).max(50).optional()
  })
)

/** One queued item on the wire, pulled from or returned to a paired Conidia. */
export const PeerMailItem = lazyZodSchema(() =>
  z.object({
    conversationId: z.string(),
    sequence: z.number().int().positive(),
    messageId: z.string(),
    kind: z.string().optional(),
    payload: z.string()
  })
)

export const PeerMailAckParams = lazyZodSchema(() =>
  z.object({
    acknowledgments: z
      .array(
        z.object({
          conversationId: requiredString('Missing conversation ID'),
          throughSequence: z.number().int().nonnegative()
        })
      )
      .max(50)
  })
)

/** One reply on the wire: the fields the opening Conidia stores as mail for its agent. */
export const PeerMailRelayPayload = lazyZodSchema(() =>
  z.object({
    senderLabel: z.string().min(1),
    /** The replier on the paired Conidia, where a reply to this one goes. */
    fromAddress: z.string().min(1),
    subject: z.string(),
    body: z.string(),
    threadId: z.string().nullable(),
    /** The message this answers. Every reply a Conidia sends names it; an older Conidia omits it. */
    replyTo: LINE.optional(),
    sender: PeerMailSender.optional(),
    /** A notice that a request the opening Conidia sent went unanswered; an older Conidia ignores it. */
    notice: z.object({ requestId: LINE }).optional()
  })
)

/** An ask an agent here queued for a paired computer to pull: peer mail it delivers there, plus the
 *  chat the asker acts for, which that computer checks its introductions against. */
export const ClientAskPayload = lazyZodSchema(() =>
  PeerMailDeliverParams.omit({
    conversationId: true,
    messageId: true
  }).extend({
    rootSession: z.string().min(1).max(500)
  })
)

/** A reply an agent here sent to mail a paired computer's agent sent it, on the same conversation. */
export const ClientReplyPayload = lazyZodSchema(() =>
  z.object({
    senderLabel: z.string().min(1),
    /** The agent on that computer it answers. */
    to: z.string().min(1),
    subject: z.string(),
    body: z.string(),
    threadId: z.string().nullable(),
    /** The message this answers; an older Conidia omits it. */
    replyTo: LINE.optional(),
    sender: PeerMailSender.optional()
  })
)
