// Only process-exited may commit; dispatched phases nest under prepared for released readers.
import {
  serializeConidiadActivationRecord,
  withDeactivatedVersion,
  withDeactivatedVersionCommitted,
  type ConidiadActivationRecord
} from '../activation/conidiad-activation-record'
import { CONIDIAD_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from '../activation/conidiad-activation-transaction-schema'
import type { ConidiadManagedStopRequest } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'

export type ConidiadDecommissionTransaction = {
  schemaVersion: typeof CONIDIAD_ACTIVATION_TRANSACTION_SCHEMA_VERSION
  transactionId: string
  operation: 'decommission'
  phase: 'prepared' | 'stop-dispatched' | 'process-exited'
  startedAt: string
  updatedAt: string
  activeVersion: string
  recordBefore: ConidiadActivationRecord
  recordAfter: ConidiadActivationRecord
  request: ConidiadManagedStopRequest | null
}

/** Released desktops drop this field. */
type ConidiadDecommissionDispatch = {
  phase: 'stop-dispatched' | 'process-exited'
  request: ConidiadManagedStopRequest
}

type ConidiadDecommissionJournal = Omit<ConidiadDecommissionTransaction, 'phase' | 'request'> & {
  phase: 'prepared'
  request: null
  dispatched?: ConidiadDecommissionDispatch
}

export type ConidiadDecommissionRecoveryPlan =
  | { action: 'confirm-decommissioned'; version: string; record: ConidiadActivationRecord | null }
  /** Completion or cancellation must settle a possibly delivered request. */
  | { action: 'resume-stop'; request: ConidiadManagedStopRequest; record: ConidiadActivationRecord }
  | { action: 'keep-serving'; version: string }

export function createConidiadDecommissionTransaction(options: {
  transactionId: string
  recordBefore: ConidiadActivationRecord & { active: string }
  now: Date
}): ConidiadDecommissionTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: CONIDIAD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'decommission',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    activeVersion: options.recordBefore.active,
    recordBefore: options.recordBefore,
    recordAfter: withDeactivatedVersion(options.recordBefore),
    request: null
  }
}

export function withConidiadDecommissionStopDispatched(
  transaction: ConidiadDecommissionTransaction,
  request: ConidiadManagedStopRequest,
  now: Date
): ConidiadDecommissionTransaction {
  return { ...transaction, phase: 'stop-dispatched', updatedAt: now.toISOString(), request }
}

export function withConidiadDecommissionProcessExited(
  transaction: ConidiadDecommissionTransaction,
  now: Date
): ConidiadDecommissionTransaction {
  return { ...transaction, phase: 'process-exited', updatedAt: now.toISOString() }
}

/** Keep top-level prepared so released readers relaunch the recorded build instead of downgrading.
 * Their parser drops dispatched; their completed-stop path loses activeAppVersion protection. */
export function conidiadDecommissionJournal(
  transaction: ConidiadDecommissionTransaction
): ConidiadDecommissionJournal {
  const { phase, request, ...rest } = transaction
  return phase === 'prepared' || !request
    ? { ...rest, phase: 'prepared', request: null }
    : { ...rest, phase: 'prepared', request: null, dispatched: { phase, request } }
}

export function conidiadDecommissionTransactionDefect(
  transaction: ConidiadDecommissionTransaction
): string | null {
  if (transaction.recordBefore.active !== transaction.activeVersion) {
    return 'decommission version does not match recordBefore'
  }
  if (
    serializeConidiadActivationRecord(transaction.recordAfter) !==
    serializeConidiadActivationRecord(withDeactivatedVersion(transaction.recordBefore))
  ) {
    return 'recordAfter is not the deactivated recordBefore'
  }
  if (transaction.request && transaction.request.version !== transaction.activeVersion) {
    return 'stop request names another version'
  }
  return null
}

export function planConidiadDecommissionRecovery(
  transaction: ConidiadDecommissionTransaction,
  committed: boolean
): ConidiadDecommissionRecoveryPlan {
  if (committed) {
    return { action: 'confirm-decommissioned', version: transaction.activeVersion, record: null }
  }
  if (transaction.phase === 'process-exited') {
    return {
      action: 'confirm-decommissioned',
      version: transaction.activeVersion,
      record: committedConidiadDecommissionRecord(transaction)
    }
  }
  if (transaction.phase === 'stop-dispatched' && transaction.request) {
    return {
      action: 'resume-stop',
      request: transaction.request,
      record: committedConidiadDecommissionRecord(transaction)
    }
  }
  return { action: 'keep-serving', version: transaction.activeVersion }
}

/** Preserve advisory fields alongside the journaled recordAfter. */
export function committedConidiadDecommissionRecord(
  transaction: ConidiadDecommissionTransaction
): ConidiadActivationRecord {
  return withDeactivatedVersionCommitted(transaction.recordBefore)
}
