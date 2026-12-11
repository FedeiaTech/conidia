// Journal instance-bound stop under the activation fence; refuse live/unknown terminal census and deactivate only after proven exit.
import { randomUUID } from 'node:crypto'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'
import {
  readConidiadActivationRecord,
  writeConidiadActivationRecord
} from '../activation/conidiad-activation-record-store'
import { sameConidiadActivationRecord } from '../activation/conidiad-activation-transaction'
import { writeConidiadActivationTransaction } from '../activation/conidiad-activation-transaction-store'
import { withConidiadActivationLock } from '../activation/conidiad-activation-lock'
import { conidiadActivationFenceRefusal } from '../activation/conidiad-activation-fence-hold'
import { runFencedStop } from '../activation/conidiad-fenced-stop'
import {
  committedConidiadDecommissionRecord,
  createConidiadDecommissionTransaction,
  withConidiadDecommissionProcessExited,
  withConidiadDecommissionStopDispatched
} from '../lifecycle/conidiad-decommission-transaction'
import {
  createConidiadManagedStopRequest,
  readRemoteConidiadManagedStopTarget
} from '../lifecycle/conidiad-managed-remote-stop'
import { settleConidiadDecommissionStop } from '../lifecycle/conidiad-decommission-stop'
import type { ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'
import type { ConidiadDecommissionResult } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-decommission'
import {
  CONIDIAD_UPDATE_ADMISSION_FENCE_MS,
  type ConidiadTerminalCensus
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import type { ConidiadTerminalCensusRequestOptions } from '../lifecycle/conidiad-terminal-census-client'

type ConidiadDecommissionOptions = ConidiadSlotOptions & {
  /** Refuse if the host record changed since caller review. */
  record: ConidiadActivationRecord
  /** Fresh census must prove no live or uncounted terminals. */
  census: ConidiadTerminalCensus
  fencedCensus?: (options: ConidiadTerminalCensusRequestOptions) => Promise<ConidiadTerminalCensus>
  now?: () => Date
}

type Refusal = Extract<ConidiadDecommissionResult, { outcome: 'refused' }>

function refuse(verdict: Refusal['verdict'], code: string, reason: string): Refusal {
  return { outcome: 'refused', verdict, code, reason }
}

function censusRefusal(census: ConidiadTerminalCensus): Refusal | null {
  if (census.liveSessions === null) {
    return refuse(
      'unverifiable',
      'conidiad_decommission_census_unavailable',
      'The terminal daemon did not answer a session count, so decommissioning could end ' +
        'running work. Retry when the host answers.'
    )
  }
  if (census.liveSessions > 0) {
    return refuse(
      'live',
      'conidiad_decommission_terminals_running',
      `${census.liveSessions} terminal${census.liveSessions === 1 ? ' is' : 's are'} still ` +
        'running on this host. Close them before decommissioning the server.'
    )
  }
  return null
}

export async function decommissionRemoteConidiad(
  options: ConidiadDecommissionOptions
): Promise<ConidiadDecommissionResult> {
  const now = options.now ?? ((): Date => new Date())
  return withConidiadActivationLock(
    options,
    async (lock) => {
      const record = await readConidiadActivationRecord(options)
      if (!sameConidiadActivationRecord(record, options.record)) {
        return refuse(
          'unverifiable',
          'conidiad_decommission_record_changed',
          'The host activation record changed since it was reviewed. Refresh and try again.'
        )
      }
      const activeVersion = record.active
      if (!activeVersion) {
        return refuse(
          'unverifiable',
          'conidiad_decommission_nothing_active',
          'No conidiad version is active on this host, so there is nothing to decommission.'
        )
      }
      const census = censusRefusal(options.census)
      if (census) {
        return census
      }
      const target = await readRemoteConidiadManagedStopTarget(options, activeVersion)
      if (target.state === 'refused') {
        return refuse(target.verdict, target.code, target.reason)
      }

      let transaction = createConidiadDecommissionTransaction({
        transactionId: randomUUID(),
        recordBefore: { ...record, active: activeVersion },
        now: now()
      })
      const prepared = transaction
      const prepare = () => writeConidiadActivationTransaction(options, prepared)
      const stale = (): Refusal =>
        refuse(
          'unverifiable',
          'conidiad_decommission_census_stale',
          'The terminal count may have gone stale before stopping the server. Retry when ready.'
        )
      const dispatch = async (admissionDeadline?: number, stillFenced?: () => boolean) => {
        lock.retainOnError()
        const stopRequest = createConidiadManagedStopRequest(
          target.context,
          transaction.transactionId,
          admissionDeadline
        )
        // Persist the exact request before the command may deliver it.
        transaction = withConidiadDecommissionStopDispatched(prepared, stopRequest, now())
        await writeConidiadActivationTransaction(options, transaction)
        if (stillFenced && !stillFenced()) {
          await prepare()
          return { state: 'stale' as const }
        }
        return settleConidiadDecommissionStop(options, stopRequest, stillFenced)
      }
      let settlement: Awaited<ReturnType<typeof dispatch>>
      const count = options.fencedCensus
      if (target.fencedManagedStop && count) {
        const fenced = await runFencedStop({
          admissionFenceId: transaction.transactionId,
          recountCensus: (admissionFenceId) =>
            count({ admissionFenceId, closeAdmissionForMs: CONIDIAD_UPDATE_ADMISSION_FENCE_MS }),
          releaseIncumbentAdmission: async (admissionFenceId) => {
            await count({ admissionFenceId, closeAdmissionForMs: 0 })
          },
          now: () => now().getTime(),
          refuse: (recount) => censusRefusal(recount) ?? fencedCensusRefusal(recount),
          prepare,
          stale,
          stop: (stillFenced, deadline) => dispatch(deadline, stillFenced),
          stopMayHaveBeenSent: (result) => result.state === 'unsettled' || result.state === 'exited'
        })
        if ('refused' in fenced) {
          return fenced.refused
        }
        settlement = fenced.stopped
      } else {
        await prepare()
        settlement = await dispatch()
      }
      if (settlement.state === 'stale') {
        return stale()
      }
      if (settlement.state === 'withdrawn') {
        return refuse(settlement.verdict, 'conidiad_decommission_stop_withdrawn', settlement.reason)
      }
      if (settlement.state === 'unsettled') {
        lock.retain()
        return refuse(settlement.verdict, 'conidiad_decommission_stop_unsettled', settlement.reason)
      }
      transaction = withConidiadDecommissionProcessExited(transaction, now())
      await writeConidiadActivationTransaction(options, transaction)
      await writeConidiadActivationRecord(options, committedConidiadDecommissionRecord(transaction))
      return {
        outcome: 'decommissioned',
        version: activeVersion,
        retirement: settlement.retirement
      }
    },
    async () => {
      const refusal = await conidiadActivationFenceRefusal(options, 'stop')
      return refuse('unverifiable', refusal.code, refusal.reason)
    }
  )
}

function fencedCensusRefusal(census: ConidiadTerminalCensus): Refusal | null {
  if (!census.admissionClosedUntil || census.chatSessions == null) {
    return refuse(
      'unverifiable',
      'conidiad_decommission_census_unavailable',
      'The server could not fence new launches and count live work. Retry when the host answers.'
    )
  }
  if (census.chatSessions > 0) {
    return refuse(
      'live',
      'conidiad_decommission_chats_running',
      'Chats are still running on this host. Close them before decommissioning the server.'
    )
  }
  return null
}
