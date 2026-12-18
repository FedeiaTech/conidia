import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { getSharedWorktreeAgentRowsSelector } from '@/components/sidebar/workspace-card/activity/worktree-agent-rows-projection'
import { readRuntimeFilePreview } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'

/**
 * Copies a colony file into the Artifacts library and reports the outcome. A file on a remote
 * host (SSH or paired server) is read through its runtime first, then stored like a local one.
 */
export async function saveFileToArtifacts(
  filePath: string,
  worktreeId: string | null,
  remote?: RuntimeFileOperationArgs | null
): Promise<void> {
  const state = useAppStore.getState()
  const worktree = worktreeId ? findWorktreeById(state, worktreeId) : null
  const agent = worktreeId
    ? (getSharedWorktreeAgentRowsSelector(worktreeId)(state)[0]?.agentType ?? null)
    : null
  const origin = {
    sourcePath: filePath,
    colonyId: worktreeId,
    colonyName: worktree?.displayName ?? null,
    agent
  }
  let result: Awaited<ReturnType<typeof window.api.artifacts.save>>
  if (remote) {
    try {
      const read = await readRuntimeFilePreview(remote, filePath)
      result = await window.api.artifacts.saveContent({
        ...origin,
        content: read.content,
        encoding: read.isBinary ? 'base64' : 'utf8'
      })
    } catch (error) {
      result = { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  } else {
    result = await window.api.artifacts.save(origin)
  }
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

/** `isRemote` without a runtime route (a bare SSH connection id) cannot be read from here. */
export function canSaveFileToArtifacts(args: {
  isDirectory: boolean
  isRemote: boolean
  hasRuntimeRoute?: boolean
}): boolean {
  return (
    !args.isDirectory &&
    (!args.isRemote || args.hasRuntimeRoute === true) &&
    (globalThis as { __CONIDIA_WEB_CLIENT__?: boolean }).__CONIDIA_WEB_CLIENT__ !== true
  )
}
