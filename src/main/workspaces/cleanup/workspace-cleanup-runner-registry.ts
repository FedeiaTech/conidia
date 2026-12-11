import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import type { WorkspaceCleanupRunner } from './workspace-cleanup-runner'

// Keyed by runtime: desktop main and conidiad each own one runner for their own repos.
const runners = new WeakMap<ConidiaRuntimeService, WorkspaceCleanupRunner>()
const runnerLoaders = new WeakMap<
  ConidiaRuntimeService,
  () => Promise<WorkspaceCleanupRunner | null>
>()

export function setWorkspaceCleanupRunner(
  runtime: ConidiaRuntimeService,
  runner: WorkspaceCleanupRunner
): void {
  runners.set(runtime, runner)
}

export function registerWorkspaceCleanupRunnerLoader(
  runtime: ConidiaRuntimeService,
  loader: () => Promise<WorkspaceCleanupRunner | null>
): void {
  runnerLoaders.set(runtime, loader)
}

export function getWorkspaceCleanupRunner(
  runtime: ConidiaRuntimeService
): WorkspaceCleanupRunner | undefined {
  return runners.get(runtime)
}

export function requireWorkspaceCleanupRunner(runtime: ConidiaRuntimeService): WorkspaceCleanupRunner {
  const runner = runners.get(runtime)
  if (!runner) {
    throw new Error('Workspace cleanup is not running on this host.')
  }
  return runner
}

export async function ensureWorkspaceCleanupRunner(
  runtime: ConidiaRuntimeService
): Promise<WorkspaceCleanupRunner> {
  const existing = runners.get(runtime)
  if (existing) {
    return existing
  }
  const loader = runnerLoaders.get(runtime)
  if (loader) {
    const loaded = await loader()
    if (loaded) {
      return loaded
    }
  }
  return requireWorkspaceCleanupRunner(runtime)
}
