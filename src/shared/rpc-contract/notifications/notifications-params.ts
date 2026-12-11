import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const NotificationUnsubscribeParams = lazyZodSchema(() =>
  z.object({
    subscriptionId: z
      .unknown()
      .transform((value) => (typeof value === 'string' && value.length > 0 ? value : ''))
      .pipe(z.string().min(1, 'Missing subscriptionId'))
  })
)

// Catch up after the delivered sequence; epoch identifies its counter lifetime across desktop restarts
//. Old clients retain seq-only cuts; replaying a watermark cannot duplicate already-delivered sequences.
export const NotificationGetMissedSinceParams = lazyZodSchema(() =>
  z.object({
    lastSeenSeq: z.number().int().min(0, 'lastSeenSeq must be a non-negative integer'),
    epoch: z.string().optional(),
    includeDesktopSuppressed: z.boolean().optional(),
    deliveredPushes: z
      .array(
        z.object({
          notificationId: z.string().min(1).max(2048),
          notificationEpoch: z.string().min(1).max(128),
          notificationSeq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
        })
      )
      .max(256)
      .optional()
  })
)

export const NotificationsSubscribeParams = lazyZodSchema(() =>
  z.object({ includeDesktopSuppressed: z.boolean().optional() }).optional()
)

export const NotificationReportDesktopPresenceParams = lazyZodSchema(() =>
  z.object({ away: z.boolean() })
)
