// Pre-stop census can go stale; only fenced idle-daemon retirement proves snapshot replacement safe.
import {
  readRemoteConidiadManagedStopTarget,
  type ConidiadManagedStopTarget
} from './conidiad-managed-remote-stop'
import { settleConidiadDecommissionStop } from './conidiad-decommission-stop'
import type { ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'
import type { ConidiadManagedStopRequest } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'

type ConidiadRollbackBarrier =
  | { state: 'retired' }
  | { state: 'withdrawn'; reason: string }
  /** Stop underway or unconfirmed; retain the fence. */
  | { state: 'unsettled'; reason: string }
  /** Exit without proof of idle terminals requires restarting the incumbent. */
  | { state: 'unproven'; reason: string }

export async function readConidiadRollbackBarrierTarget(
  options: ConidiadSlotOptions,
  version: string
): Promise<ConidiadManagedStopTarget> {
  const target = await readRemoteConidiadManagedStopTarget(options, version)
  return target.state === 'ready'
    ? target
    : {
        ...target,
        code: 'conidiad_rollback_terminal_barrier_unavailable',
        reason:
          `${target.reason} A rollback needs conidiad to prove no terminal runs at its stop; ` +
          'nothing was changed.'
      }
}

export async function stopIncumbentBehindTerminalBarrier(
  options: ConidiadSlotOptions,
  request: ConidiadManagedStopRequest,
  stillFenced: () => boolean
): Promise<ConidiadRollbackBarrier> {
  const settlement = await settleConidiadDecommissionStop(options, request, stillFenced)
  if (settlement.state === 'withdrawn' || settlement.state === 'unsettled') {
    return { state: settlement.state, reason: settlement.reason }
  }
  if (settlement.retirement === 'retired') {
    return { state: 'retired' }
  }
  return {
    state: 'unproven',
    reason:
      `conidiad ${request.version} stopped, but its terminal daemon reported ` +
      `${settlement.retirement} work at the stop, so the older snapshot was not restored.`
  }
}

type ConidiadRollbackBarrierRefusal = {
  outcome: 'refused' | 'failed'
  code: string
  reason: string
  retainFence: boolean
  restartIncumbent: boolean
}

/** Only retired daemons permit replacing current state with an older snapshot. */
export function rollbackBarrierRefusal(
  barrier: ConidiadRollbackBarrier
): ConidiadRollbackBarrierRefusal | null {
  switch (barrier.state) {
    case 'retired':
      return null
    case 'withdrawn':
      return {
        outcome: 'failed',
        code: 'conidiad_rollback_stop_withdrawn',
        reason: barrier.reason,
        retainFence: false,
        restartIncumbent: false
      }
    case 'unsettled':
      return {
        outcome: 'failed',
        code: 'conidiad_rollback_stop_incomplete',
        reason: `${barrier.reason} Nothing was restored.`,
        retainFence: true,
        restartIncumbent: false
      }
    case 'unproven':
      return {
        outcome: 'refused',
        code: 'conidiad_rollback_terminals_at_stop',
        reason: barrier.reason,
        retainFence: false,
        restartIncumbent: true
      }
  }
}
