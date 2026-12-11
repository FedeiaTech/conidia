import { errorMessage } from '../../../shared/errors/error-message'
import {
  ConidiadPreflightUnansweredError,
  preflightInstalledConidiad
} from '../install/conidiad-remote-preflight'

type ConidiadCandidatePreflightFailure = {
  // A failed preflight is remembered as host incompatibility; an unanswered one is retried next connect.
  code: 'conidiad_candidate_preflight_failed' | 'conidiad_candidate_preflight_unanswered'
  failure: string
}

/** Preflight before any stop; asked to, the candidate also names the daemon generations under the served data root. */
export async function preflightConidiadCandidate(
  options: Omit<Parameters<typeof preflightInstalledConidiad>[0], 'probeDaemonsUnder'> & {
    userDataDir: string
  },
  probeDaemons: boolean
): Promise<
  { hostDaemonProtocols: readonly number[] | undefined } | ConidiadCandidatePreflightFailure
> {
  try {
    const answer = await preflightInstalledConidiad({
      ...options,
      ...(probeDaemons ? { probeDaemonsUnder: options.userDataDir } : {})
    })
    return { hostDaemonProtocols: answer.liveDaemonProtocols ?? undefined }
  } catch (error) {
    options.signal?.throwIfAborted()
    return {
      code:
        error instanceof ConidiadPreflightUnansweredError
          ? 'conidiad_candidate_preflight_unanswered'
          : 'conidiad_candidate_preflight_failed',
      failure: `Candidate profile preflight failed; the incumbent was not stopped: ${errorMessage(error)}`
    }
  }
}
