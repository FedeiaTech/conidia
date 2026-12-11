import type {
  Automation,
  AutomationWorkspaceMode
} from '../../../../shared/automations/automation-definition'
import type { Repo } from '../../../../shared/repository/repo-types'
import { hostQualifiedRepoSelector } from '../../workspaces/catalog/runtime-repo-selector'
import { parseExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type {
  RuntimeAutomationTargetInput,
  RuntimeAutomationTargetResolvers
} from './runtime-automation-run-context'

export type { RuntimeAutomationTargetResolvers }

export type RuntimeAutomationTarget = {
  projectId: string
  workspaceMode: AutomationWorkspaceMode
  workspaceId?: string | null
  repo: Repo | null
}

export async function resolveRuntimeAutomationTarget(
  resolvers: RuntimeAutomationTargetResolvers,
  input: RuntimeAutomationTargetInput,
  current?: Automation
): Promise<RuntimeAutomationTarget> {
  const hasRepo = input.repo !== undefined
  const hasWorkspace = input.workspace !== undefined
  if (
    current?.workspaceMode === 'existing' &&
    hasRepo &&
    !hasWorkspace &&
    input.workspaceMode !== 'new_per_run'
  ) {
    throw new Error(
      'Repo updates for existing-workspace automation require workspaceMode new_per_run.'
    )
  }
  const contextHost = parseExecutionHostId(
    input.runContext?.hostId ??
      (!input.repo && !input.workspace ? current?.runContext?.hostId : undefined)
  )
  const hostId = contextHost?.kind === 'runtime' ? 'local' : contextHost?.id
  const workspace = input.workspace
    ? await resolvers.showManagedWorktree(input.workspace, hostId)
    : null
  const repoSelector =
    input.repo ??
    (workspace?.repoId
      ? `id:${workspace.repoId}`
      : current?.projectId
        ? `id:${current.projectId}`
        : null)
  const repo = repoSelector
    ? await resolvers.showRepo(hostQualifiedRepoSelector(repoSelector, hostId ?? workspace?.hostId))
    : null
  const workspaceMode =
    input.workspaceMode ??
    (workspace
      ? 'existing'
      : input.repo && !current
        ? 'new_per_run'
        : (current?.workspaceMode ?? 'new_per_run'))
  if (workspaceMode === 'existing') {
    const workspaceId = workspace?.id ?? current?.workspaceId
    const projectId = workspace?.repoId ?? current?.projectId
    if (repo && repo.id !== projectId) {
      throw new Error('Selected workspace belongs to a different repo.')
    }
    if (!workspaceId || !projectId) {
      throw new Error('Existing-workspace automation requires --workspace.')
    }
    return { projectId, workspaceMode, workspaceId, repo }
  }
  const projectId = repo?.id ?? workspace?.repoId ?? current?.projectId
  if (!projectId) {
    throw new Error('Automation requires --repo or --workspace.')
  }
  return { projectId, workspaceMode: 'new_per_run', workspaceId: null, repo }
}
