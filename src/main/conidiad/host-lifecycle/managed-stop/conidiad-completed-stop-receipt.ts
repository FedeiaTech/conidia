import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { z } from 'zod'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import {
  CONIDIAD_STOP_RECEIPTS_DIRNAME,
  ConidiadCompletedStopReceiptSchema,
  ConidiadManagedStopRequestSchema,
  ConidiadDaemonRetirementRecordSchema,
  conidiadManagedStopRequestKey,
  type ConidiadCompletedStopReceipt,
  type ConidiadDaemonRetirementRecord,
  type ConidiadManagedStopRequest
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'

const RECEIPT_MAX_BYTES = 64 * 1024

type ReceiptKind = 'completed' | 'retirement' | 'decision'

export function conidiadStopReceiptPath(request: ConidiadManagedStopRequest, kind: ReceiptKind): string {
  const { transactionId, instance } = ConidiadManagedStopRequestSchema.parse(request)
  const suffix = kind === 'completed' ? '' : `.${kind}`
  return join(
    dirname(instance.lockPath),
    CONIDIAD_STOP_RECEIPTS_DIRNAME,
    `${transactionId}${suffix}.json`
  )
}

/** Absent returns null; mismatched request receipts throw. */
export function readConidiadStopReceipt<T extends { request: ConidiadManagedStopRequest }>(
  request: ConidiadManagedStopRequest,
  kind: ReceiptKind,
  schema: z.ZodType<T>
): T | null {
  const path = conidiadStopReceiptPath(request, kind)
  try {
    if (!lstatSync(path).isFile()) {
      throw new Error('conidiad_stop_receipt_unverifiable')
    }
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    throw error
  }
  const receipt = schema.parse(
    JSON.parse(readNodeFileSyncWithinLimit(path, RECEIPT_MAX_BYTES).buffer.toString('utf8'))
  )
  if (conidiadManagedStopRequestKey(receipt.request) !== conidiadManagedStopRequestKey(request)) {
    throw new Error('conidiad_stop_receipt_mismatch')
  }
  return receipt
}

function writeReceipt(request: ConidiadManagedStopRequest, kind: ReceiptKind, receipt: unknown): void {
  if (!writeDurableSecureJsonFile(conidiadStopReceiptPath(request, kind), receipt)) {
    throw new Error('conidiad_stop_receipt_permissions_unconfirmed')
  }
}

export function readConidiadCompletedStopReceipt(
  request: ConidiadManagedStopRequest
): ConidiadCompletedStopReceipt | null {
  return readConidiadStopReceipt(request, 'completed', ConidiadCompletedStopReceiptSchema)
}

/** Persist only after proven exit and fsync even existing receipts.
 * Missing retirement records remain unverifiable. */
export function persistConidiadCompletedStopReceipt(
  request: ConidiadManagedStopRequest,
  exitedAt: Date
): ConidiadCompletedStopReceipt {
  const parsed = ConidiadManagedStopRequestSchema.parse(request)
  const retirement = parsed.retireIdleDaemon
    ? (readConidiadDaemonRetirementRecord(parsed)?.retirement ?? 'unverifiable')
    : undefined
  const receipt = readConidiadCompletedStopReceipt(parsed) ?? {
    schemaVersion: 1 as const,
    kind: 'conidiad_managed_stop_completed' as const,
    request: parsed,
    exitedAt: exitedAt.toISOString(),
    ...(retirement ? { retirement } : {})
  }
  writeReceipt(parsed, 'completed', receipt)
  return receipt
}

export function readConidiadDaemonRetirementRecord(
  request: ConidiadManagedStopRequest
): ConidiadDaemonRetirementRecord | null {
  return readConidiadStopReceipt(request, 'retirement', ConidiadDaemonRetirementRecordSchema)
}

export function persistConidiadDaemonRetirementRecord(
  request: ConidiadManagedStopRequest,
  outcome: Pick<ConidiadDaemonRetirementRecord, 'retirement' | 'liveSessions' | 'reason'>
): void {
  writeReceipt(request, 'retirement', {
    schemaVersion: 1,
    kind: 'conidiad_managed_stop_retirement',
    request: ConidiadManagedStopRequestSchema.parse(request),
    // Name fields explicitly; extra in-process fields would fail the strict schema.
    retirement: outcome.retirement,
    liveSessions: outcome.liveSessions,
    reason: outcome.reason
  })
}
