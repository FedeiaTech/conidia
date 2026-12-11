import { startConidiad } from '../host-runtime/conidiad-entry'
import process from 'node:process'
import { resolveConidiadInstallRoot } from '../host-runtime/conidiad-app-paths'
import { CONIDIAD_USAGE, parseArgs } from './conidiad-command-arguments'
import {
  installConidiadShutdownSignals,
  type ConidiadShutdownTrigger
} from '../host-lifecycle/conidiad-lifecycle'
import { installConidiadProcessErrorGuards } from '../host-lifecycle/conidiad-process-error-guards'
import { installConidiadStopRequestListeners } from '../host-lifecycle/managed-stop/conidiad-stop-request-listener'
import { prepareConidiadManagedStop } from '../host-lifecycle/managed-stop/conidiad-managed-stop-admission'
import { CONIDIAD_MANAGED_STOP_PREPARE_DEADLINE_MS } from '../host-lifecycle/managed-stop/conidiad-stop-deadlines'
import {
  abortConidiadCandidateCommit,
  takeConidiadSupervisorChannel
} from '../host-lifecycle/conidiad-supervisor-channel'
import { bindConidiadIdleShutdown } from '../host-lifecycle/idle-exit/conidiad-managed-idle-exit-host'

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(CONIDIAD_USAGE)
    return
  }
  // A supervised child must be stoppable by its supervisor before it can take the profile.
  const supervisor = takeConidiadSupervisorChannel()
  if (supervisor.owned && !process.connected) {
    console.error('conidiad: the supervisor is already gone; not starting')
    process.exit(1)
  }
  await supervisor.armed().catch((error: unknown) => {
    console.error(`conidiad: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
  let shutdownTrigger: ConidiadShutdownTrigger | null = null
  // Fire-and-forget startup work can reject before its first await completes.
  installConidiadProcessErrorGuards(() => shutdownTrigger)
  const startup = startConidiad(options)
  const requestShutdown = installConidiadShutdownSignals(async () => {
    // An uncommitted candidate would otherwise hold startup, and so this stop, until the deadline.
    abortConidiadCandidateCommit('stop requested')
    return (await startup).stop()
  })
  shutdownTrigger = requestShutdown
  const handle = await startup
  // Stop requests must name the runtime/instance established by startup.
  installConidiadStopRequestListeners(
    (managedStop) =>
      requestShutdown(
        'stop request',
        undefined,
        0,
        managedStop
          ? {
              run: (signal) =>
                prepareConidiadManagedStop(managedStop, undefined, undefined, undefined, signal),
              deadlineMs: CONIDIAD_MANAGED_STOP_PREPARE_DEADLINE_MS
            }
          : undefined
      ),
    {
      installRoot: resolveConidiadInstallRoot(),
      managedStop: handle.managedStop
    }
  )
  bindConidiadIdleShutdown(requestShutdown)
}
