import { useEffect } from 'react'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { SourceControlWorktreeOperationState } from '../panel/use-worktree-operation-state'
import type { ConidiaRebaseMarker } from '../panel/worktree-operation-store'
import { conidiaRebaseMarkerIsRetired, conidiaRebaseMarkerMatches } from './conidia-rebase-marker'

/** After Conidia's own rebase, hide Pull/Sync/FF/Push while the branch still diverges from the same tip. */
export function useConidiaRebaseMarker({
  branchName,
  operationStore,
  conidiaRebase,
  remoteStatus
}: {
  branchName: string
  operationStore: SourceControlWorktreeOperationState['operationStore']
  conidiaRebase: ConidiaRebaseMarker | null
  remoteStatus: GitUpstreamStatus | undefined
}): boolean {
  const applies =
    conidiaRebase !== null && conidiaRebaseMarkerMatches(conidiaRebase, branchName, remoteStatus)
  const retired =
    conidiaRebase !== null && conidiaRebaseMarkerIsRetired(conidiaRebase, branchName, remoteStatus)
  // Readings right after the rebase are still pre-rebase ones; only a seen match arms mismatch retirement.
  const promote = applies && conidiaRebase?.state === 'done'
  const matchedBehind = remoteStatus?.behind
  useEffect(() => {
    const current = operationStore.getState().conidiaRebase
    if (retired) {
      operationStore.setState({ conidiaRebase: null })
    } else if (promote && current) {
      operationStore.setState({
        conidiaRebase: { ...current, state: 'active', behind: matchedBehind }
      })
    }
  }, [matchedBehind, operationStore, promote, retired])
  return applies && !retired
}
