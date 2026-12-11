import type { Store } from '../../persistence/loading-store/store'
import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import { startWorkspaceCleanupRunner } from '../../workspaces/cleanup/workspace-cleanup-runner-startup'
import { getWorkspaceCleanupRunner } from '../../workspaces/cleanup/workspace-cleanup-runner-registry'
import { conidiadAutomationsKeepHostBusy, startConidiadAutomations } from './conidiad-automations'
import type { ConidiadUsageClients } from './conidiad-usage-service'

/** The host's own background jobs: automation schedules and workspace cleanup rules. */
export function startConidiadSchedulers(
  runtime: ConidiaRuntimeService,
  store: Store,
  usage: ConidiadUsageClients,
  registerCleanup: (cleanup: () => void) => void
): void {
  startConidiadAutomations(runtime, store, usage, registerCleanup)
  const cleanupRunner = startWorkspaceCleanupRunner(runtime, store)
  registerCleanup(() => cleanupRunner?.stop())
}

/** A cleanup run mid-removal must finish before idle exit, like a pending automation run. */
export function conidiadSchedulersKeepHostBusy(runtime: ConidiaRuntimeService, store: Store): boolean {
  return (
    conidiadAutomationsKeepHostBusy(store) || getWorkspaceCleanupRunner(runtime)?.isRunning() === true
  )
}
