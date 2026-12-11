import { rmSync } from 'node:fs'
import type {
  ConidiadManagedStopCancellation,
  ConidiadManagedStopRequest
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { claimConidiadManagedStopDecision } from './conidiad-managed-stop-decision'
import {
  conidiadManagedStopRequestPath,
  readConidiadManagedStopRequest
} from './conidiad-managed-stop-request'

/** Dispatched stops cannot be canceled; their completion verdict remains authoritative. */
export function cancelConidiadManagedStop(
  request: ConidiadManagedStopRequest,
  standingCancellation: 'canceled' | null = null
): ConidiadManagedStopCancellation['outcome'] {
  const outcome = standingCancellation ?? claimConidiadManagedStopDecision(request, 'canceled')
  if (outcome === 'canceled') {
    withdrawConidiadManagedStopRequest(request)
  }
  return outcome
}

export function withdrawConidiadManagedStopRequest(request: ConidiadManagedStopRequest): void {
  const path = conidiadManagedStopRequestPath(request.instance)
  try {
    if (readConidiadManagedStopRequest(path).transactionId === request.transactionId) {
      rmSync(path, { force: true })
    }
  } catch {
    // The persisted decision fences this transaction even if its request is gone.
  }
}
