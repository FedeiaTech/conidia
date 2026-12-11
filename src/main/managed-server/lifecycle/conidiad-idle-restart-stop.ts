/**
 * The stop half of restarting an idle conidiad in place: under the host lock, recount with terminal
 * admission closed, and stop only at zero terminals, retiring the idle daemon with it. The caller
 * wakes the slot again over its own transport (an SSH restart, or a WSL host relaunch).
 */
import { randomUUID } from 'node:crypto'
import {
  withConidiadActivationLock,
  type ConidiadActivationLockControl
} from '../activation/conidiad-activation-lock'
import { readConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import { runFencedStop, type updateTerminalCounts } from '../activation/conidiad-fenced-stop'
import type { ConidiadTerminalCensus } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import type { ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'
import {
  createConidiadManagedStopRequest,
  readRemoteConidiadManagedStopTarget
} from './conidiad-managed-remote-stop'
import { stopIncumbentBehindTerminalBarrier } from './conidiad-rollback-terminal-barrier'

export type ConidiadIdleRestartStop =
  | { state: 'retired'; version: string }
  /** The surviving daemon still spawns terminals with old attribution. */
  | { state: 'daemon-kept'; version: string; reason: string }
  /** Serving or possibly stopping; do not start another instance. */
  | { state: 'kept'; reason: string; mayBeStopping?: true }
  | { state: 'terminals-running'; liveSessions: number | null }

type RestartCounts = Pick<
  ReturnType<typeof updateTerminalCounts>,
  'recountCensus' | 'releaseIncumbentAdmission'
> & {
  /** Other live work on the fenced recount that keeps the server serving, as the kept reason. */
  refuseOtherWork?: (census: ConidiadTerminalCensus) => string | null
}

/** Stops the active conidiad only if a fenced recount proves zero terminals. */
export async function stopIdleConidiadForRestart(
  slot: ConidiadSlotOptions,
  counts: RestartCounts
): Promise<ConidiadIdleRestartStop> {
  return await withConidiadActivationLock(
    slot,
    (lock) => recountThenStop(slot, lock, counts),
    (): ConidiadIdleRestartStop => ({
      state: 'kept',
      reason: 'An update, rollback or recovery holds this host; try again when it finishes.'
    })
  )
}

/** Only the host lock holder may close/reopen admission, preserving other runs' fences. */
async function recountThenStop(
  slot: ConidiadSlotOptions,
  lock: ConidiadActivationLockControl,
  counts: RestartCounts
): Promise<ConidiadIdleRestartStop> {
  // Check the slot under the lock before asking that same runtime for a fence.
  const active = (await readConidiadActivationRecord(slot)).active
  if (!active) {
    return { state: 'kept', reason: 'This host has no activated Conidia server.' }
  }
  const target = await readRemoteConidiadManagedStopTarget(slot, active)
  if (target.state === 'refused') {
    return { state: 'kept', reason: target.reason }
  }
  const transactionId = randomUUID()
  const fenced = await runFencedStop({
    ...counts,
    admissionFenceId: target.fencedManagedStop ? transactionId : undefined,
    now: Date.now,
    refuse: (census): ConidiadIdleRestartStop | null => {
      if (census.liveSessions !== 0) {
        return { state: 'terminals-running', liveSessions: census.liveSessions }
      }
      const otherWork =
        counts.refuseOtherWork?.(census) ??
        ((census.chatSessions ?? 0) > 0
          ? 'Chats are running on this server. Close them before restarting it.'
          : target.fencedManagedStop && census.chatSessions !== 0
            ? 'Conidia could not verify that the server has no running chats. Retry when the host answers.'
            : null)
      return otherWork === null ? null : { state: 'kept', reason: otherWork }
    },
    stale: (): ConidiadIdleRestartStop => STALE_COUNT,
    stop: (stillFenced, deadline) =>
      stopRetiringIdleDaemon(
        slot,
        lock,
        createConidiadManagedStopRequest(target.context, transactionId, deadline),
        stillFenced
      ),
    // Woken servers start with admission open; only unsent stops need reopening.
    stopMayHaveBeenSent: (outcome) =>
      outcome.state === 'retired' ||
      outcome.state === 'daemon-kept' ||
      (outcome.state === 'kept' && outcome.mayBeStopping === true)
  })
  return 'refused' in fenced ? fenced.refused : fenced.stopped
}

const STALE_COUNT: ConidiadIdleRestartStop = {
  state: 'kept',
  reason: 'The terminal count went stale before the stop. Restart again.'
}

async function stopRetiringIdleDaemon(
  slot: ConidiadSlotOptions,
  lock: ConidiadActivationLockControl,
  request: ReturnType<typeof createConidiadManagedStopRequest>,
  stillFenced: () => boolean
): Promise<ConidiadIdleRestartStop> {
  const barrier = await stopIncumbentBehindTerminalBarrier(slot, request, stillFenced)
  switch (barrier.state) {
    case 'retired':
      return { state: 'retired', version: request.version }
    case 'unproven':
      return {
        state: 'daemon-kept',
        version: request.version,
        reason:
          'This host’s Conidia server restarted, but its terminal daemon kept running because a terminal ' +
          'was open at the stop, so terminals may still lack local network access.'
      }
    case 'unsettled':
      // Recovery must retain the fence while conidiad may still be stopping.
      lock.retain()
      return { state: 'kept', reason: barrier.reason, mayBeStopping: true }
    case 'withdrawn':
      return { state: 'kept', reason: barrier.reason }
  }
}
