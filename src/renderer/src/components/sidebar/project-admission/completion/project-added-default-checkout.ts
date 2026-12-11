import { useAppStore } from '@/store/index'
import { activateAndRevealWorktree } from '@/lib/workspace/activation/worktree-activation'
import type { DetectedWorktreeListResult, Worktree } from '../../../../../../shared/worktree/types'
import { relativePathInsideRoot } from '../../../../../../shared/file-access/cross-platform-path'
import { markOnboardingProjectAdded } from '@/components/onboarding/onboarding-project-checklist'
import { finalizeImportedRepoAfterSkip } from './add-repo-skip-finalization'
import {
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import {
  selectDetectedWorktreesByRepo,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'

export function getProjectDefaultCheckout(worktrees: readonly Worktree[]): Worktree | null {
  return worktrees.find((worktree) => worktree.isMainWorktree) ?? null
}

function getProjectWorktreesForHost<T extends Worktree>(
  worktrees: readonly T[],
  executionHostId?: ExecutionHostId
): T[] {
  if (!executionHostId) {
    return [...worktrees]
  }
  const parsedHost = parseExecutionHostId(executionHostId)
  return worktrees.filter((worktree) => {
    if (parsedHost?.kind === 'runtime') {
      if (worktree.runtimeOwnerEnvironmentId) {
        return worktree.runtimeOwnerEnvironmentId === parsedHost.environmentId
      }
      // Colliding repo IDs may carry only hostId, so match runtime-qualified hosts too.
      return worktree.hostId === executionHostId
    }
    if (worktree.runtimeOwnerEnvironmentId) {
      return false
    }
    if (worktree.hostId) {
      return worktree.hostId === executionHostId
    }
    return executionHostId === 'local'
  })
}

function ownerRefreshOptions(executionHostId?: ExecutionHostId) {
  return {
    requireAuthoritative: true as const,
    ...(executionHostId ? { executionHostId } : {})
  }
}

function getDetectedProjectDefaultCheckout(
  detected: DetectedWorktreeListResult | undefined,
  executionHostId?: ExecutionHostId
): DetectedWorktreeListResult['worktrees'][number] | null {
  if (detected?.authoritative !== true) {
    return null
  }
  const worktrees = getProjectWorktreesForHost(detected.worktrees, executionHostId)
  // Adding a project never reveals discovered worktrees: a picked linked worktree opens itself.
  return (
    worktrees.find((worktree) => worktree.isMainWorktree && worktree.visible) ??
    worktrees.find((worktree) => worktree.selectedCheckout) ??
    worktrees.find((worktree) => worktree.isMainWorktree) ??
    null
  )
}

async function findDetectedDefaultCheckout(
  repoId: string,
  executionHostId?: ExecutionHostId
): Promise<Worktree | null> {
  const state = useAppStore.getState()
  const detected = selectDetectedWorktreesByRepo(state)[repoId]
  const detectedDefaultCheckout = getDetectedProjectDefaultCheckout(detected, executionHostId)
  if (!detectedDefaultCheckout) {
    return null
  }
  if (!detectedDefaultCheckout.visible) {
    // Projects saved through a symlinked path by older builds or hosts don't recognise their own
    // checkout; show the project as before so the add still opens it.
    const updated = executionHostId
      ? await state.updateRepo(
          repoId,
          { externalWorktreeVisibility: 'show' },
          { hostId: executionHostId }
        )
      : await state.updateRepo(repoId, { externalWorktreeVisibility: 'show' })
    if (!updated) {
      return null
    }
  }
  const refreshed = await useAppStore
    .getState()
    .fetchWorktrees(repoId, ownerRefreshOptions(executionHostId))
  if (!refreshed) {
    return null
  }
  return (
    getProjectWorktreesForHost(
      selectWorktreesByRepo(useAppStore.getState())[repoId] ?? [],
      executionHostId
    ).find((candidate) => candidate.id === detectedDefaultCheckout.id) ?? null
  )
}

function resolveInitialCwdForDefaultCheckout(
  defaultCheckout: Worktree,
  selectedPath: string | undefined
): string | undefined {
  if (!selectedPath) {
    return undefined
  }
  const relativePath = relativePathInsideRoot(defaultCheckout.path, selectedPath)
  return relativePath && relativePath.length > 0 ? selectedPath : undefined
}

export async function openProjectDefaultCheckout({
  repoId,
  selectedPath,
  executionHostId
}: {
  repoId: string
  selectedPath?: string
  executionHostId?: ExecutionHostId
}): Promise<void> {
  let defaultCheckout = getProjectDefaultCheckout(
    getProjectWorktreesForHost(
      selectWorktreesByRepo(useAppStore.getState())[repoId] ?? [],
      executionHostId
    )
  )
  if (!defaultCheckout) {
    defaultCheckout = await findDetectedDefaultCheckout(repoId, executionHostId)
  }

  if (defaultCheckout) {
    const initialCwd = resolveInitialCwdForDefaultCheckout(defaultCheckout, selectedPath)
    // Why user-open: adding the project is the user's open, so its first tab follows their Chat UI/Terminal choice.
    activateAndRevealWorktree(defaultCheckout.id, {
      navigationIntent: 'user-open',
      ...(initialCwd ? { initialCwd } : {}),
      ...(executionHostId ? { executionHostId } : {})
    })
    return
  }
  finalizeImportedRepoAfterSkip(useAppStore.getState(), repoId)
}

export async function finishProjectAddWithDefaultCheckout({
  repoId,
  selectedPath,
  closeModal,
  executionHostId
}: {
  repoId: string
  selectedPath?: string
  closeModal: () => void
  executionHostId?: ExecutionHostId
}): Promise<void> {
  await markOnboardingProjectAdded('addedRepo')
  closeModal()
  await openProjectDefaultCheckout({
    repoId,
    selectedPath,
    executionHostId
  })
}
