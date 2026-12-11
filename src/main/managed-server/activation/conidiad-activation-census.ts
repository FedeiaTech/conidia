/** Which census an activation may plan on, and when it asks the candidate which daemons are alive. */
import type { ConidiadDeployOptions } from '../install/conidiad-remote-deploy'
import type { ConidiadActivationRecord } from './conidiad-activation-record'
import { planConidiadUpdate, type ConidiadUpdateForce } from './conidiad-update-plan'
import {
  isAnsweredConidiadTerminalCensus,
  type ConidiadTerminalCensus,
  UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import {
  censusNeedsHostDaemonProtocols,
  CURRENT_CONIDIAD_DAEMON_PROTOCOL
} from './conidiad-daemon-protocol-crossing'

export type ConidiadUpdatePlan = ReturnType<typeof planConidiadUpdate>

export function countedLockedRecord(
  options: Pick<ConidiadDeployOptions, 'censusRecord'>,
  record: ConidiadActivationRecord
): boolean {
  const counted = options.censusRecord
  return (
    !counted || (counted.active === record.active && counted.activatedAt === record.activatedAt)
  )
}

/** A census of another incumbent cannot authorize stopping this one. */
export function censusForLockedRecord(
  options: Pick<ConidiadDeployOptions, 'censusRecord' | 'census'>,
  record: ConidiadActivationRecord
): ConidiadTerminalCensus {
  return countedLockedRecord(options, record) ? options.census : UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
}

/** Old hosts cannot name mixed generations, nor a dead daemon count sessions; the candidate can. */
export function asksCandidateForLiveDaemons(
  census: ConidiadTerminalCensus,
  force: ConidiadUpdateForce | undefined
): boolean {
  // Only full force probes an uncounted census: a failed probe must not mark a deferred host incompatible.
  return (
    censusNeedsHostDaemonProtocols(census) ||
    (force === true && census.liveSessions === null && isAnsweredConidiadTerminalCensus(census))
  )
}

export function conidiadUpdatePlanner(
  record: ConidiadActivationRecord,
  candidateVersion: string,
  force: ConidiadUpdateForce | undefined
): (census: ConidiadTerminalCensus, hostDaemonProtocols?: readonly number[]) => ConidiadUpdatePlan {
  return (census, hostDaemonProtocols) =>
    planConidiadUpdate({
      record,
      candidateVersion,
      census,
      candidateDaemonProtocol: CURRENT_CONIDIAD_DAEMON_PROTOCOL,
      ...(hostDaemonProtocols ? { hostDaemonProtocols } : {}),
      ...(force !== undefined ? { force } : {})
    })
}
