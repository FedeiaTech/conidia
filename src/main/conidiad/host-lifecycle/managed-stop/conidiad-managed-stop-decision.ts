// Exclusive hard links arbitrate stop versus cancel; cancel cannot succeed once dispatch wins.
import { linkSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  ConidiadManagedStopDecisionSchema,
  ConidiadManagedStopRequestSchema,
  type ConidiadManagedStopDecision,
  type ConidiadManagedStopRequest
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { conidiadStopReceiptPath, readConidiadStopReceipt } from './conidiad-completed-stop-receipt'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'

type ConidiadManagedStopDecisionValue = ConidiadManagedStopDecision['decision']

export function readConidiadManagedStopDecision(
  request: ConidiadManagedStopRequest
): ConidiadManagedStopDecisionValue | null {
  return readConidiadStopReceipt(request, 'decision', ConidiadManagedStopDecisionSchema)?.decision ?? null
}

export function claimConidiadManagedStopDecision(
  input: ConidiadManagedStopRequest,
  decision: ConidiadManagedStopDecisionValue
): ConidiadManagedStopDecisionValue
export function claimConidiadManagedStopDecision(
  input: ConidiadManagedStopRequest,
  decision: ConidiadManagedStopDecisionValue,
  mayClaim: () => boolean
): ConidiadManagedStopDecisionValue | null
export function claimConidiadManagedStopDecision(
  input: ConidiadManagedStopRequest,
  decision: ConidiadManagedStopDecisionValue,
  mayClaim?: () => boolean
): ConidiadManagedStopDecisionValue | null {
  const request = ConidiadManagedStopRequestSchema.parse(input)
  const path = conidiadStopReceiptPath(request, 'decision')
  const staged = `${path}.${process.pid}.${randomUUID()}.staged`
  const record: ConidiadManagedStopDecision = {
    schemaVersion: 1,
    kind: 'conidiad_managed_stop_decision',
    request,
    decision
  }
  if (!writeDurableSecureJsonFile(staged, record)) {
    rmSync(staged, { force: true })
    throw new Error('conidiad_managed_stop_decision_permissions_unconfirmed')
  }
  try {
    const canClaim = mayClaim?.() ?? true
    if (canClaim) {
      try {
        linkSync(staged, path)
        return decision
      } catch (error) {
        if (!hasErrorCode(error, 'EEXIST')) {
          throw error
        }
      }
    }
    // Expiration prevents a new claim. A committed decision still owns the stop.
    const standing = readConidiadManagedStopDecision(request)
    if (!standing && canClaim) {
      throw new Error('conidiad_managed_stop_decision_unverifiable')
    }
    return standing
  } finally {
    try {
      rmSync(staged, { force: true })
    } catch (error) {
      console.warn('[conidiad] could not remove staged managed-stop decision:', error)
    }
  }
}
