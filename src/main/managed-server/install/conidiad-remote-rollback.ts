// Rollback restores a pre-activation snapshot: older builds may not understand newer state.
// Stop, rescue, restore, then launch; the rescue and fenced journal allow recovery of interrupted steps.
import { logConidiadActivationOutcome } from '../activation/conidiad-activation-outcome-log'
import type { ConidiadHostTransport } from './conidiad-host-transport'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'
import type { ConidiadTerminalCensus } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import type { ConidiadActivationVerdict } from '../activation/conidiad-activation-gate'
import type { ConidiadDaemonProtocolFacts } from '../activation/conidiad-daemon-protocol-crossing'
import { readConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import { sameConidiadActivationRecord } from '../activation/conidiad-activation-transaction'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  resolveConidiadActivationReadinessTimeout,
  withConidiadActivationLock
} from '../activation/conidiad-activation-lock'
import { conidiadActivationFenceRefusal } from '../activation/conidiad-activation-fence-hold'
import { CONIDIAD_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-profile-preflight'
import { rollbackConidiadLocked } from '../lifecycle/conidiad-rollback-transition'

export type ConidiadRollbackOptions = {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  record: ConidiadActivationRecord
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  census: ConidiadTerminalCensus
  /** Close terminal admission, then recount under the host lock; any failure is unverifiable. */
  recountCensus: (admissionFenceId?: string) => Promise<ConidiadTerminalCensus>
  /** Reopen admission if rollback leaves the incumbent serving. */
  releaseIncumbentAdmission: (admissionFenceId?: string) => Promise<void>
  /** Expected hash from the client's copy of the rollback target. */
  targetBuildHash: string
  /** Protocol facts from the same target bytes. */
  targetDaemonProtocol: ConidiadDaemonProtocolFacts
  readinessTimeoutMs?: number
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type ConidiadRollbackResult =
  | { outcome: 'rolled-back'; target: string; discarded: string[]; verdict: ConidiadActivationVerdict }
  | { outcome: 'refused'; code: string; reason: string }
  | { outcome: 'failed'; code: string; reason: string }

export async function rollbackConidiad(input: ConidiadRollbackOptions): Promise<ConidiadRollbackResult> {
  const options = {
    ...input,
    readinessTimeoutMs: resolveConidiadActivationReadinessTimeout(
      input.readinessTimeoutMs,
      CONIDIAD_STARTUP_READINESS_TIMEOUT_MS
    )
  }
  return logConidiadActivationOutcome(
    `rollback to ${options.record.previous ?? 'none'}`,
    () =>
      withConidiadActivationLock(
        options,
        async (lock) => {
          if (
            !sameConidiadActivationRecord(await readConidiadActivationRecord(options), options.record)
          ) {
            return {
              outcome: 'refused',
              code: 'conidiad_rollback_record_changed',
              reason:
                'The host activation record changed while this rollback was waiting. Refresh the ' +
                'host state and review the new rollback target before trying again.'
            }
          }
          return rollbackConidiadLocked(options, lock)
        },
        async () => {
          const { code, reason } = await conidiadActivationFenceRefusal(options, 'rollback')
          return { outcome: 'refused', code, reason }
        }
      ),
    ['rolled-back']
  )
}
