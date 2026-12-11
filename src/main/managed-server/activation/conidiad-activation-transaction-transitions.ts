import type { ConidiadActivationRecord } from './conidiad-activation-record'
import { CONIDIAD_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from './conidiad-activation-transaction-schema'
import type { ConidiadCandidateProcess } from './conidiad-foreground-candidate-process'
import type {
  ConidiadActivateTransaction,
  ConidiadRollbackTransaction
} from './conidiad-activation-transaction'

export function createConidiadActivationTransaction(options: {
  transactionId: string
  candidateVersion: string
  appVersion?: string
  recordBefore: ConidiadActivationRecord
  snapshotDirName: string
  now: Date
}): ConidiadActivateTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: CONIDIAD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'activate',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    candidateVersion: options.candidateVersion,
    candidateAppVersion: options.appVersion ?? null,
    recordBefore: options.recordBefore,
    recordAfter: null,
    snapshot: { dirName: options.snapshotDirName, state: 'pending' }
  }
}

export function withConidiadActivationIncumbentStopped(
  transaction: ConidiadActivateTransaction,
  now: Date
): ConidiadActivateTransaction {
  return {
    ...transaction,
    phase: 'incumbent-stopped',
    updatedAt: now.toISOString()
  }
}

export function withConidiadActivationSnapshot(
  transaction: ConidiadActivateTransaction,
  state: 'captured' | 'empty',
  now: Date
): ConidiadActivateTransaction {
  return {
    ...transaction,
    phase: 'snapshot-captured',
    updatedAt: now.toISOString(),
    snapshot: { dirName: transaction.snapshot.dirName, state }
  }
}

export function withConidiadActivationCandidateProcess(
  transaction: ConidiadActivateTransaction,
  candidateProcess: ConidiadCandidateProcess,
  now: Date
): ConidiadActivateTransaction {
  return { ...transaction, updatedAt: now.toISOString(), candidateProcess }
}

export function withConidiadActivationCandidateReady(
  transaction: ConidiadActivateTransaction,
  recordAfter: ConidiadActivationRecord,
  now: Date
): ConidiadActivateTransaction {
  return {
    ...transaction,
    phase: 'candidate-ready',
    updatedAt: now.toISOString(),
    recordAfter
  }
}

export function createConidiadRollbackTransaction(options: {
  transactionId: string
  incumbentVersion: string
  targetVersion: string
  recordBefore: ConidiadActivationRecord
  recordAfter: ConidiadActivationRecord
  rescueDirName: string
  now: Date
}): ConidiadRollbackTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: CONIDIAD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'rollback',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    incumbentVersion: options.incumbentVersion,
    targetVersion: options.targetVersion,
    recordBefore: options.recordBefore,
    recordAfter: options.recordAfter,
    rescue: { dirName: options.rescueDirName, state: 'pending' }
  }
}

export function withConidiadRollbackPhase(
  { stopRequest: _stopRequest, ...transaction }: ConidiadRollbackTransaction,
  phase: 'incumbent-stopped' | 'rollback-state-restored' | 'target-ready',
  now: Date
): ConidiadRollbackTransaction {
  return { ...transaction, phase, updatedAt: now.toISOString() }
}

export function withConidiadRollbackRescue(
  transaction: ConidiadRollbackTransaction,
  state: 'captured' | 'empty',
  now: Date
): ConidiadRollbackTransaction {
  return {
    ...transaction,
    phase: 'rescue-captured',
    updatedAt: now.toISOString(),
    rescue: { dirName: transaction.rescue.dirName, state }
  }
}
