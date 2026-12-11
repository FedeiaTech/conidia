// Lost stop answers are unverifiable; only confirmed exit or cancellation releases the fence.
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  cancelRemoteConidiadManagedStop,
  completeRemoteConidiadManagedStop,
  ConidiadManagedStopDispatchExpiredError
} from './conidiad-managed-remote-stop'
import type { ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'
import type {
  ConidiadDaemonRetirementVerdict,
  ConidiadManagedStopRequest
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { errorMessage } from '../../../shared/errors/error-message'

type ConidiadDecommissionStopSettlement =
  | { state: 'exited'; retirement: ConidiadDaemonRetirementVerdict }
  /** Confirmed cancellation leaves the incumbent serving. */
  | { state: 'withdrawn'; verdict: 'live' | 'unverifiable'; reason: string }
  /** Stop underway or unconfirmed; retain the fence. */
  | { state: 'unsettled'; verdict: 'live' | 'unverifiable'; reason: string }

export async function settleConidiadDecommissionStop(
  options: ConidiadSlotOptions,
  request: ConidiadManagedStopRequest,
  stillFenced?: () => boolean
): Promise<ConidiadDecommissionStopSettlement> {
  let verdict: 'live' | 'unverifiable'
  let reason: string
  try {
    const completion = await completeRemoteConidiadManagedStop(options, request, stillFenced)
    if (completion.verdict === 'exited') {
      // A completion without a recorded outcome proves exit but not retirement.
      return { state: 'exited', retirement: completion.retirement ?? 'unverifiable' }
    }
    verdict = completion.verdict
    reason = `conidiad ${request.version} did not exit (${completion.verdict}).`
  } catch (error) {
    if (error instanceof ConidiadManagedStopDispatchExpiredError) {
      return { state: 'withdrawn', verdict: 'unverifiable', reason: error.message }
    }
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    verdict = 'unverifiable'
    reason = `The host gave no verifiable stop verdict: ${errorMessage(error)}`
  }
  try {
    const cancellation = await cancelRemoteConidiadManagedStop(options, request)
    if (cancellation.outcome === 'canceled') {
      return {
        state: 'withdrawn',
        verdict,
        reason: `${reason} The stop request was withdrawn; conidiad keeps serving.`
      }
    }
    return {
      state: 'unsettled',
      verdict: 'live',
      reason: `${reason} conidiad already acted on the request and is still stopping.`
    }
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      state: 'unsettled',
      verdict: 'unverifiable',
      reason: `${reason} Withdrawing the request gave no verifiable answer: ${errorMessage(error)}`
    }
  }
}

/** Completion can publish. Recovery first arbitrates with the listener over an unclaimed intent. */
export async function recoverFencedConidiadStop(
  options: ConidiadSlotOptions,
  request: ConidiadManagedStopRequest
): Promise<ConidiadDecommissionStopSettlement> {
  const cancellation = await cancelRemoteConidiadManagedStop(options, request)
  return cancellation.outcome === 'canceled'
    ? { state: 'withdrawn', verdict: 'live', reason: 'The unclaimed stop was withdrawn.' }
    : settleConidiadDecommissionStop(options, request)
}
