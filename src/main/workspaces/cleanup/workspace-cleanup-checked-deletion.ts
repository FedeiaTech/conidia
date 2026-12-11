import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
import {
  deleteLostContact,
  observeTerminals,
  runWorkspaceLifecycleCommand,
  workspaceLifecycleKey
} from '../../runtime/workspaces/lifecycle/workspace-lifecycle-commands'
import { errorMessage } from '../../../shared/errors/error-message'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import type { WorkspaceCleanupEvaluation } from '../../../shared/workspace-cleanup/workspace-cleanup-evaluation'
import type { WorkspaceCleanupRunRow } from '../../../shared/workspace-cleanup/workspace-cleanup-run'
import type { WorkspaceCleanupWorkspace } from './workspace-cleanup-run-evidence'

export function describeRemovalError(error: unknown): string {
  return errorMessage(error).split(/\r?\n/)[0] || 'Removal failed.'
}

export type RemovalOutcome = Pick<
  WorkspaceCleanupRunRow,
  'outcome' | 'reason' | 'keepCause' | 'waiting' | 'keptOnRecheck' | 'branchKept' | 'error'
>

function assertCleanupRunning(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new Error('Cleanup stopped before removing this workspace.')
  }
}

export async function deleteCheckedWorkspace(args: {
  runtime: ConidiaRuntimeService
  store: RuntimeStore
  workspace: WorkspaceCleanupWorkspace
  recheck: Extract<WorkspaceCleanupEvaluation, { action: 'delete' | 'archive' }>
  signal?: AbortSignal
}): Promise<RemovalOutcome> {
  const { runtime, workspace, recheck, signal } = args
  const { worktreeId, executionHostId } = workspace.ref
  const selector = `id:${worktreeId}`
  // Cleanup only collects checkouts owned by this execution host.
  const hostId = executionHostId ?? LOCAL_EXECUTION_HOST_ID
  const run = async (): Promise<RemovalOutcome> => {
    assertCleanupRunning(signal)
    if (recheck.action === 'archive') {
      const archived = await runtime.archiveManagedWorktree(selector, { hostId })
      return { outcome: 'archived', reason: recheck.reason, branchKept: archived.branch }
    }
    // Never forced: Git's own dirty-checkout refusal stays the last guard.
    const result = await runtime.removeManagedWorktree(selector, {
      hostId,
      waitForBackgroundRemoval: true
    })
    if (result.replacementCheckoutAtPath) {
      const error = 'A replacement checkout appeared at this path, so the workspace was kept.'
      return { outcome: 'failed', reason: recheck.reason, error }
    }
    return {
      outcome: 'removed',
      reason: recheck.reason,
      ...(result.preservedBranch ? { branchKept: result.preservedBranch.branchName } : {})
    }
  }
  try {
    assertCleanupRunning(signal)
    return await runWorkspaceLifecycleCommand(
      runtime.workspaceLifecycle,
      workspaceLifecycleKey(hostId, worktreeId),
      {
        kind: 'delete',
        run,
        lostContact: deleteLostContact,
        observe: observeTerminals(runtime, selector),
        // A manual removal must not join a cleanup that can be vetoed.
        delete: { key: `cleanup:${recheck.action}`, force: false, label: worktreeId }
      }
    )
  } catch (error) {
    return { outcome: 'failed', error: describeRemovalError(error) }
  }
}
