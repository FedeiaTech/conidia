import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { getSharedWorktreeAgentRowsSelector } from '@/components/sidebar/workspace-card/activity/worktree-agent-rows-projection'

/** Copies a local colony file into the Artifacts library and reports the outcome. */
export async function saveFileToArtifacts(
  filePath: string,
  worktreeId: string | null
): Promise<void> {
  const state = useAppStore.getState()
  const worktree = worktreeId ? findWorktreeById(state, worktreeId) : null
  const agent = worktreeId
    ? (getSharedWorktreeAgentRowsSelector(worktreeId)(state)[0]?.agentType ?? null)
    : null
  const result = await window.api.artifacts.save({
    sourcePath: filePath,
    colonyId: worktreeId,
    colonyName: worktree?.displayName ?? null,
    agent
  })
  if (result.ok) {
    toast.success(
      translate('auto.lib.artifacts.saveFileToArtifacts.saved', 'Saved to Artifacts: {{value0}}', {
        value0: result.value.name
      }),
      {
        action: {
          label: translate('auto.lib.artifacts.saveFileToArtifacts.view', 'View'),
          onClick: () => useAppStore.getState().openArtifactsPage()
        }
      }
    )
    return
  }
  toast.error(
    translate('auto.lib.artifacts.saveFileToArtifacts.failed', 'Could not save to Artifacts'),
    { description: result.error }
  )
}

export function canSaveFileToArtifacts(args: { isDirectory: boolean; isRemote: boolean }): boolean {
  return (
    !args.isDirectory &&
    !args.isRemote &&
    (globalThis as { __CONIDIA_WEB_CLIENT__?: boolean }).__CONIDIA_WEB_CLIENT__ !== true
  )
}
