import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import type { BackendServiceCleanup } from '../../backend/service-composition'
import type { Store } from '../../persistence/loading-store/store'
import type { AiVaultSearchSettings } from '../../../shared/ai-vault/search/ai-vault-search-settings'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { CONIDIA_LAYOUT_OWNER_IS_MAIN } from '../../../shared/workspace-layout/layout-owner-switch'

/** Wires store-backed runtime services that conidiad owns once the runtime is constructed. */
export async function attachConidiadRuntimeServices(args: {
  runtime: ConidiaRuntimeService
  store: Store
  registerCleanup: (cleanup: BackendServiceCleanup) => void
  attachAccounts: () => void
}): Promise<void> {
  const { runtime, store, registerCleanup } = args
  // Agent detection answers RPC before release reclaim, and must count Conidia's copies then too.
  const { provideManagedAgentDetection } =
    await import('../../runtime/rpc/methods/host-management/managed-copy-detection')
  provideManagedAgentDetection()

  const { installFirstWorkRenameHookSubscription } =
    await import('../../agent-hooks/first-work/first-work-rename-hook-subscription')
  const { firstWorkRenameDeps } =
    await import('../../agent-hooks/first-work/first-work-rename-runtime')
  registerCleanup(installFirstWorkRenameHookSubscription(firstWorkRenameDeps(store, runtime)))
  const { installAgentTurnWorktreeActivity } =
    await import('../../agent-hooks/runtime/agent-turn-worktree-activity')
  registerCleanup(installAgentTurnWorktreeActivity())

  args.attachAccounts()
  const { wireGitHubIssueLinkTitleFill } =
    await import('../../github/workspace-links/github-issue-link-title-wiring')
  registerCleanup(wireGitHubIssueLinkTitleFill(store, runtime))
  // No renderer writes this host's PR cache; served reads fill it for worktree.ps and cleanup.
  const { installHostPRCache } =
    await import('../../github/pull-requests/refresh/host-pr-cache-backfill')
  installHostPRCache(store, runtime)
  const { installConidiadEmulatorBridge } = await import('./conidiad-emulator-bridge')
  installConidiadEmulatorBridge(runtime, registerCleanup)
}

/** Starts session search plus the rule and speech services paired clients read through this host. */
export async function startConidiadHostSearchAndModels(
  store: Store,
  userDataPath: string
): Promise<{ apply(settings: AiVaultSearchSettings): void; dispose(): void } | null> {
  const { installConidiadSessionSearchService } = await import('./conidiad-session-search')
  const { sessionSearchScopeCatalogFromStore } =
    await import('../../ai-vault-search/scope/session-search-store-scope-catalog')
  const sessionSearch = await installConidiadSessionSearchService({
    userDataPath,
    getSettings: () => store.getSettings(),
    // Workspace/Project scopes resolve through this host's own registrations, read per search.
    getScopeCatalog: () => sessionSearchScopeCatalogFromStore(store, LOCAL_EXECUTION_HOST_ID)
  })
  getAppEnvironment().onWillQuit(() => sessionSearch?.dispose())

  // Paired phones dictate through this host; keep its model loaded the same way the desktop does.
  const { startSpeechModelWarmup } = await import('../../speech/speech-model-warmup')
  startSpeechModelWarmup(store)
  return sessionSearch
}

export async function repairConidiadDuplicatePtyPanes(
  store: Store,
  runtime: ConidiaRuntimeService
): Promise<void> {
  if (!CONIDIA_LAYOUT_OWNER_IS_MAIN) {
    return
  }
  const { repairDuplicatePtyPanesOnStart } =
    await import('../../runtime/terminal/identity/moved-pane-owner-rekey')
  // Wait behind earlier writes and persist repair before reconciliation/RPC admission.
  await repairDuplicatePtyPanesOnStart(store, runtime)
}

/** First RPC clients must see a fully published graph. */
export async function publishConidiadRuntimeGraph(runtime: ConidiaRuntimeService): Promise<void> {
  const { publishHeadlessRuntimeGraph } =
    await import('../../runtime/session-graph/headless-runtime-graph')
  publishHeadlessRuntimeGraph(runtime)
  // Only the runtime can identify running shells and install deferred migrated history.
  void runtime.installPendingConidiadMigrationShellHistory().catch((error: unknown) => {
    console.error('[conidiad-migration] installing pending shell history failed:', error)
  })
}

export async function startConidiadManagedRuntimeReleases(
  runtime: ConidiaRuntimeService
): Promise<void> {
  const { reclaimManagedRuntimeReleasesAtLaunch, startManagedRuntimeAutoUpdates } =
    await import('../../runtime/rpc/methods/host-management/managed-runtime-install')
  reclaimManagedRuntimeReleasesAtLaunch(runtime)
  startManagedRuntimeAutoUpdates()
}

export function registerConidiadRuntimeShutdownSteps(
  runtime: ConidiaRuntimeService,
  registerCleanup: (cleanup: BackendServiceCleanup) => void
): void {
  // Run after RPC stops; later dismissal records save synchronously until exit.
  registerCleanup(() => runtime.closeNotificationDismissals())
  // Stop recovery retries before final profile flush.
  registerCleanup(() => runtime.stopRestoredMailRedrive())
  registerCleanup(() => runtime.stopLegacyWorkerTerminalRecovery())
}
