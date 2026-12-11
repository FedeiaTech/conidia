import type { ConidiadManagedStopRequest } from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { persistConidiadDaemonRetirementRecord } from './conidiad-completed-stop-receipt'
import type { ConidiadDaemonRetirement } from '../../daemon/conidiad-daemon-retirement'
import { stopConidiadAutomationScheduler } from '../../host-runtime/conidiad-automations'
import { holdConidiadTerminalAdmissionUntilExit } from './conidiad-stop-terminal-admission'
import { markHostShuttingDown } from '../../../startup/quit/host-shutdown-state'

// Keep daemon imports lazy so entry loading cannot initialize native code.
async function retireLazily(signal?: AbortSignal): Promise<ConidiadDaemonRetirement> {
  const { retireConidiadDaemonIfIdle } = await import('../../daemon/conidiad-daemon-retirement')
  return retireConidiadDaemonIfIdle(signal ? { signal } : {})
}

/** Record managed-stop outcomes without vetoing the stop. */
export async function prepareConidiadManagedStop(
  request: ConidiadManagedStopRequest,
  retire: (signal?: AbortSignal) => Promise<ConidiadDaemonRetirement> = retireLazily,
  stopAutomations: () => void = stopConidiadAutomationScheduler,
  holdTerminalAdmission: () => void = holdConidiadTerminalAdmissionUntilExit,
  signal?: AbortSignal
): Promise<void> {
  // Shutting down from here, before the drain, so nothing gated on it starts during retirement.
  markHostShuttingDown()
  // Fence spawns before potentially slow daemon retirement.
  holdTerminalAdmission()
  // Stop dispatch before census so new runs cannot race shutdown.
  stopAutomations()
  if (!request.retireIdleDaemon || signal?.aborted) {
    return
  }
  const outcome = await retire(signal).catch((error: unknown): ConidiadDaemonRetirement => ({
    retirement: 'unverifiable',
    liveSessions: null,
    reason: `Retirement failed: ${error instanceof Error ? error.message : String(error)}`
  }))
  // Late completion after the bounded prepare budget elapsed must not write stale receipts.
  if (signal?.aborted) {
    return
  }
  try {
    persistConidiadDaemonRetirementRecord(request, outcome)
  } catch (error) {
    // Missing retirement records remain unverifiable to the completion reader.
    console.error('[conidiad] could not record daemon retirement:', error)
  }
}
