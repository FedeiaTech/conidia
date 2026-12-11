/** Retry live fences later, clear abandoned bare fences, and require recovery for interrupted journaled state. */
import {
  conidiadActivationFenceExists,
  withStaleConidiadActivationRecoveryLock,
  type ConidiadActivationLockOptions
} from './conidiad-activation-lock'
import { readConidiadActivationTransaction } from './conidiad-activation-transaction-store'
import { conidiadActivationFenceLockDir } from './conidiad-activation-transaction'
import { isRelayInstallLockStale } from '../install/remote-install-lock'
import { findExitedOwnLockToken } from './conidiad-exited-own-lock'
import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'

export const CONIDIAD_ACTIVATION_FENCE_BUSY_CODE = 'conidiad_activation_fence_busy'
const CONIDIAD_ACTIVATION_RECOVERY_REQUIRED_CODE = 'conidiad_activation_recovery_required'

type ConidiadActivationFenceRefusal = {
  code: string
  reason: string
  /** Bare stale fence cleared; the caller may retry immediately. */
  cleared?: true
}

export async function conidiadActivationFenceRefusal(
  options: ConidiadActivationLockOptions,
  attempt: string
): Promise<ConidiadActivationFenceRefusal> {
  const lockDir = conidiadActivationFenceLockDir(options.host, options.remoteHome)
  const journal = (await readConidiadActivationTransaction(options).catch(() => null)) !== null
  const baseDir = conidiadRemoteBaseDir(options.host, options.remoteHome)
  const stale =
    (await findExitedOwnLockToken(options, lockDir, { baseDir, guardsStateMutation: true })) !==
      null || (await isRelayInstallLockStale(options.conn, lockDir, options.host))
  if (stale && !journal && (await clearAbandonedFence(options))) {
    return {
      code: CONIDIAD_ACTIVATION_FENCE_BUSY_CODE,
      reason: `An abandoned fence held this host and was cleared; the ${attempt} is retried.`,
      cleared: true
    }
  }
  const stuck = stale || (journal && !(await conidiadActivationFenceExists(options).catch(() => true)))
  return stuck
    ? {
        code: CONIDIAD_ACTIVATION_RECOVERY_REQUIRED_CODE,
        reason: `An interrupted update or stop holds this host, so the ${attempt} did not start. Recover it first.`
      }
    : {
        code: CONIDIAD_ACTIVATION_FENCE_BUSY_CODE,
        reason: `Another run is changing this host’s Conidia server, so the ${attempt} did not start. It is retried on a later connect.`
      }
}

/** Drop a stale fence only after rechecking under takeover that no journal appeared. */
async function clearAbandonedFence(options: ConidiadActivationLockOptions): Promise<boolean> {
  try {
    return await withStaleConidiadActivationRecoveryLock(options, async (lock) => {
      if (await readConidiadActivationTransaction(options)) {
        lock.retain()
        return false
      }
      return true
    })
  } catch {
    // Failed takeover leaves the fence intact for normal refusal classification.
    return false
  }
}
