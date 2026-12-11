import {
  conidiadActivationTransactionPath,
  parseConidiadActivationTransaction,
  serializeConidiadActivationTransaction,
  type ConidiadActivationTransaction
} from './conidiad-activation-transaction'
import {
  readBoundedConidiadRemoteRecord,
  writeAtomicConidiadRemoteRecord
} from '../install/conidiad-remote-record-file'
import type { ConidiadRemoteExecTarget } from '../install/conidiad-remote-runtime-control'
import { currentConidiadFence } from './conidiad-activation-fence-scope'

const CONIDIAD_ACTIVATION_TRANSACTION_MAX_BYTES = 64 * 1024

type ConidiadActivationTransactionStoreOptions = ConidiadRemoteExecTarget & { remoteHome: string }

/** Only verified absence returns null; unreadable journals retain the fence. */
export async function readConidiadActivationTransaction(
  options: ConidiadActivationTransactionStoreOptions
): Promise<ConidiadActivationTransaction | null> {
  const read = await readBoundedConidiadRemoteRecord(
    options,
    conidiadActivationTransactionPath(options.host, options.remoteHome),
    CONIDIAD_ACTIVATION_TRANSACTION_MAX_BYTES
  )
  const parsed = parseConidiadActivationTransaction(read.state === 'present' ? read.raw : null)
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's conidiad activation transaction: ${parsed.reason}`)
  }
  return parsed.state === 'ok' ? parsed.transaction : null
}

/** Stamp each write with its fence generation so release cannot delete another holder's journal. */
export function writeConidiadActivationTransaction(
  options: ConidiadActivationTransactionStoreOptions,
  transaction: ConidiadActivationTransaction
): Promise<void> {
  const fenceToken = currentConidiadFence()?.token
  return writeAtomicConidiadRemoteRecord(
    options,
    conidiadActivationTransactionPath(options.host, options.remoteHome),
    serializeConidiadActivationTransaction(fenceToken ? { ...transaction, fenceToken } : transaction)
  )
}
