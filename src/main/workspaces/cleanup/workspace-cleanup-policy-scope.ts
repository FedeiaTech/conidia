import type { Repo } from '../../../shared/repository/repo-types'
import {
  hasEnabledWorkspaceCleanupRule,
  resolveWorkspaceCleanupPolicy,
  type ResolvedWorkspaceCleanupPolicy,
  type WorkspaceCleanupRules
} from '../../../shared/workspace-cleanup/workspace-cleanup-policy'
import { splitWorktreeId } from '../../../shared/worktree/id'

export function resolveWorkspaceCleanupPolicyScope(args: {
  repos: ReadonlyMap<string, Repo>
  globalRules: WorkspaceCleanupRules
  scopedWorktreeId?: string
}): {
  policies: Map<string, ResolvedWorkspaceCleanupPolicy>
  anyRuleEnabled: boolean
  anyGeneralRuleEnabled: boolean
} {
  const policies = new Map<string, ResolvedWorkspaceCleanupPolicy>()
  for (const repo of args.repos.values()) {
    policies.set(
      repo.id,
      resolveWorkspaceCleanupPolicy({ workspaceCleanupPolicy: args.globalRules }, repo)
    )
  }
  const scopedRepoId = args.scopedWorktreeId
    ? splitWorktreeId(args.scopedWorktreeId)?.repoId
    : undefined
  const activePolicies = scopedRepoId
    ? [policies.get(scopedRepoId)].filter(Boolean)
    : [...policies.values()]
  return {
    policies,
    anyRuleEnabled: activePolicies.some(
      (policy) => policy && hasEnabledWorkspaceCleanupRule(policy.rules)
    ),
    anyGeneralRuleEnabled: activePolicies.some(
      (policy) => policy && hasEnabledWorkspaceCleanupRule(policy.rules)
    )
  }
}
