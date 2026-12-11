import { resolveWorkspaceCleanupPolicyScope } from './workspace-cleanup-policy-scope'
import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import { worktreeIdentityKey } from '../../../shared/worktree/id'
import {
  buildFolderMembership,
  folderGroupByKey,
  folderGroupOf,
  summaryIdentity,
  type FolderMembershipIndex
} from './workspace-cleanup-folder-membership'
import {
  pairedFolderChildrenOnce,
  type PairedFolderChildren
} from './workspace-cleanup-paired-folder-children'
import { scanWorkspaceCleanup } from '../../ipc/workspace-cleanup/workspace-cleanup-scan'
import { backfillWorkspaceCleanupPRCache } from '../../ipc/workspace-cleanup/workspace-cleanup-pr-backfill'
import type { Repo } from '../../../shared/repository/repo-types'
import {
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId
} from '../../../shared/execution-host/execution-host'
import {
  WORKSPACE_CLEANUP_TARGET_BATCH_LIMIT,
  type WorkspaceCleanupCandidate
} from '../../../shared/workspace-cleanup/workspace-cleanup'
import type {
  ResolvedWorkspaceCleanupPolicy,
  WorkspaceCleanupRules
} from '../../../shared/workspace-cleanup/workspace-cleanup-policy'
import type { WorkspaceCleanupEvaluationInput } from '../../../shared/workspace-cleanup/workspace-cleanup-evaluation'
import type { WorkspaceCleanupWorkspaceRef } from '../../../shared/workspace-cleanup/workspace-cleanup-run'
import { shortWorkspaceCleanupBranchName } from '../../../shared/workspace-cleanup/workspace-cleanup-candidate-fields'
import type { WorkspaceCleanupPaneAgentStates } from './workspace-cleanup-terminal-activity'
import {
  cleanupInputWithoutGit,
  dirtyEditorWorktreeIds,
  isOwnedCleanupSummary,
  listWorkspaceCleanupOwnedRepos,
  needsCleanupGitEvidence,
  withCleanupHostBlockers
} from './workspace-cleanup-host-evidence'

export { listWorkspaceCleanupOwnedRepos } from './workspace-cleanup-host-evidence'

const WORKTREE_PS_LIMIT = 100_000
const LIVE_AGENT_STATES = new Set(['working', 'blocked', 'waiting'])

export type WorkspaceCleanupWorkspace = {
  ref: WorkspaceCleanupWorkspaceRef
  repo: Repo
  policy: ResolvedWorkspaceCleanupPolicy
  input: WorkspaceCleanupEvaluationInput
  paneAgentStates: WorkspaceCleanupPaneAgentStates
  removing: boolean
  /** Its host identity; every workspace here is this host's. */
  identity: string
  /** The host identities of the worktrees its folder workspace lists, on any host. */
  folderSiblings: readonly string[]
  /** Local folder key (`folder:<id>`) when this workspace belongs to a folder on this host. */
  localFolderKey: string | null
  findPairedHeldFolders: FolderMembershipIndex['findPairedHeldFolders']
  readPairedFolderChildren: () => Promise<PairedFolderChildren>
}

async function scanTargets(
  store: RuntimeStore,
  runtime: ConidiaRuntimeService,
  worktreeIds: string[],
  signal: AbortSignal | undefined
): Promise<Map<string, WorkspaceCleanupCandidate>> {
  const candidates = new Map<string, WorkspaceCleanupCandidate>()
  for (let start = 0; start < worktreeIds.length; start += WORKSPACE_CLEANUP_TARGET_BATCH_LIMIT) {
    const batch = worktreeIds.slice(start, start + WORKSPACE_CLEANUP_TARGET_BATCH_LIMIT)
    // Re-stat activity: a time rule must not fire on a stale persisted stamp.
    const result = await scanWorkspaceCleanup(
      store,
      { worktreeIds: batch, refreshActivity: true },
      // Without the orchestration store the scan can't prove a worker was released.
      { signal, getOrchestrationDb: () => runtime.getExistingOrchestrationDb() }
    )
    for (const candidate of result.candidates) {
      // A same-id repo row on another host scans too; only this host's checkout is evidence here.
      if (normalizeExecutionHostId(candidate.executionHostId) === LOCAL_EXECUTION_HOST_ID) {
        candidates.set(candidate.worktreeId, candidate)
      }
    }
  }
  return candidates
}

/** Every workspace this process owns, with the evidence the evaluator reads; one id narrows it for a
 * re-check, to that workspace and its folder siblings as listed now when `withFolderSiblings` is set. */
export async function collectWorkspaceCleanupWorkspaces(args: {
  store: RuntimeStore
  runtime: ConidiaRuntimeService
  globalRules: WorkspaceCleanupRules
  now: number
  worktreeId?: string
  withFolderSiblings?: boolean
  /** Narrows a full listing to every owned member of one local folder for a group recheck. */
  folderKey?: string
  /** The scan's read of paired servers, or a fresh reader for pre-removal rechecks. */
  readPairedFolderChildren?: () => Promise<PairedFolderChildren>
  signal?: AbortSignal
}): Promise<WorkspaceCleanupWorkspace[]> {
  const { store, runtime, globalRules, now, worktreeId, folderKey, signal } = args
  const repos = listWorkspaceCleanupOwnedRepos(store)
  // A targeted re-check projects only its worktree; a folder re-check projects once for the group.
  const needsFullListing = Boolean(args.withFolderSiblings || folderKey)
  const scopedWorktreeId = needsFullListing ? undefined : worktreeId
  const { policies, anyGeneralRuleEnabled } = resolveWorkspaceCleanupPolicyScope({
    repos,
    globalRules,
    scopedWorktreeId
  })
  // When general rules are on, backfill before getWorktreePs so active/live blockers reflect post-backfill state.
  if (anyGeneralRuleEnabled) {
    await backfillWorkspaceCleanupPRCache({
      store,
      runtime,
      worktreeId: scopedWorktreeId,
      signal
    })
  }
  const readPairedFolderChildren =
    args.readPairedFolderChildren ?? pairedFolderChildrenOnce(runtime)
  const loadSummaries = async () => {
    const ps = await runtime.getWorktreePs(WORKTREE_PS_LIMIT, true, false, scopedWorktreeId)
    if (ps.truncated) {
      throw new Error('Could not list every workspace on this host.')
    }
    const membership = buildFolderMembership(store, ps.worktrees)
    const owned = ps.worktrees.filter((summary) => isOwnedCleanupSummary(summary, repos))
    const summaries =
      folderKey !== undefined
        ? folderGroupByKey(owned, folderKey, membership.localFolderKeyOf)
        : args.withFolderSiblings && worktreeId !== undefined
          ? folderGroupOf(owned, worktreeId, membership.siblingsOf)
          : owned
    return { membership, summaries }
  }
  const { membership, summaries } = await loadSummaries()
  const gitTargets = summaries
    .filter((summary) => needsCleanupGitEvidence(summary, policies.get(summary.repoId)!.rules, now))
    .map((summary) => summary.worktreeId)
  const candidates = await scanTargets(store, runtime, gitTargets, signal)

  const dirtyEditors = dirtyEditorWorktreeIds(store, runtime)
  const scanned = new Set(gitTargets)
  return summaries.map((summary) => {
    const repo = repos.get(summary.repoId)!
    const candidate = candidates.get(summary.worktreeId)
    const agentLive = summary.agents.some((agent) => LIVE_AGENT_STATES.has(agent.state))
    const paneAgentStates = new Map(summary.agents.map((agent) => [agent.paneKey, agent.state]))
    // A target Git no longer lists carries no evidence, so it can only be kept.
    const baseInput: WorkspaceCleanupEvaluationInput = candidate
      ? candidate
      : scanned.has(summary.worktreeId)
        ? { ...cleanupInputWithoutGit(summary), blockers: ['git-status-error'] }
        : cleanupInputWithoutGit(summary)
    const hostInput = withCleanupHostBlockers(
      baseInput,
      summary,
      agentLive,
      dirtyEditors.has(worktreeIdentityKey(summary.worktreeId))
    )
    const folderSiblings = membership.siblingsOf(summary)
    const localFolderKey = membership.localFolderKeyOf(summary)
    const input = hostInput
    return {
      ref: {
        worktreeId: summary.worktreeId,
        ...(candidate?.executionHostId ? { executionHostId: candidate.executionHostId } : {}),
        repoId: repo.id,
        repoName: repo.displayName,
        displayName: summary.displayName,
        branch: shortWorkspaceCleanupBranchName(summary.branch),
        path: summary.path
      },
      repo,
      policy: policies.get(summary.repoId)!,
      input,
      paneAgentStates,
      removing: summary.removing === true,
      identity: summaryIdentity(summary),
      folderSiblings,
      localFolderKey,
      findPairedHeldFolders: membership.findPairedHeldFolders,
      readPairedFolderChildren
    }
  })
}
