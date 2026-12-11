import { ConidiadCrashLoopError, wakeManagedConidiadUnlessCrashLooping } from './conidiad-managed-crash-loop'
import { wakeStoppedManagedConidiad } from './conidiad-managed-wake'
import type { ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'

/** Already-active deploys launch nothing; wake that slot only on proven exit, including after reboot. Return whether it was started. */
export async function wakeAlreadyActiveConidiad(
  options: ConidiadSlotOptions,
  /** SSH-managed hosts share the crash-loop brake with every other automatic wake. */
  managed?: { environmentId: string; hostLabel: string }
): Promise<boolean> {
  const wake = managed
    ? await wakeManagedConidiadUnlessCrashLooping(managed.environmentId, managed.hostLabel, options)
    : await wakeStoppedManagedConidiad(options)
  if (wake.outcome === 'crash-loop') {
    throw new ConidiadCrashLoopError(wake.detail)
  }
  if (wake.outcome === 'recovery-refused') {
    throw new Error(wake.reason)
  }
  return wake.outcome === 'started'
}
