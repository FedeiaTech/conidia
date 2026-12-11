import type { ConidiadMigrationManifest } from '../../../../../shared/conidiad-migration/conidiad-migration-manifest'
import {
  CONIDIAD_MIGRATION_DEPENDENCY_KINDS,
  type ConidiadMigrationDependencyKind
} from '../../../../../shared/conidiad-migration/conidiad-migration-preflight'
import type { PersistedState } from '../../../../../shared/conidia-profiles/persisted-state-types'
import type { TerminalScrollbackSnapshotStorage } from '../../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  inspectConidiadMigrationSourceSessions,
  type ConidiadMigrationSourceSessionInspection
} from './conidiad-source-session-dependencies'
import {
  collectConidiadMigrationSourceDormantState,
  conidiadMigrationLeavesBehind
} from '../dormancy/conidiad-source-dormant-state'
import {
  createConidiadMigrationSourceScope,
  conidiadMigrationOwnerMatchesScope,
  conidiadMigrationPartitionScope,
  type ConidiadMigrationSourceScope
} from '../catalog/conidiad-source-scope'
import { paneBelongsToTabs } from '../../../../../shared/workspace-session/workspace-session-pane-ownership'

export type ConidiadMigrationSourceDependencyCensus = {
  totalCount: number
  counts: Record<ConidiadMigrationDependencyKind, number>
  /** Blocker names and remedies where available. */
  names?: Partial<Record<ConidiadMigrationDependencyKind, string[]>>
}

export function collectConidiadMigrationUntransferredDependencyCensus(
  state: PersistedState,
  manifest: ConidiadMigrationManifest,
  storage?: TerminalScrollbackSnapshotStorage
): ConidiadMigrationSourceDependencyCensus {
  const scope = createConidiadMigrationSourceScope({
    source: manifest.source,
    catalog: manifest.payload,
    repos: state.repos
  })
  const sessions = inspectConidiadMigrationSourceSessions(state, {
    hostId: scope.hostId,
    ownerMatches: (ownerKey, partitionHostId) =>
      conidiadMigrationOwnerMatchesScope(
        ownerKey,
        conidiadMigrationPartitionScope(scope, partitionHostId)
      )
  })
  const dormant = collectConidiadMigrationSourceDormantState(
    state,
    manifest.source,
    manifest.payload,
    storage,
    manifest.destinationEnvironmentId
  )
  const counts: Record<ConidiadMigrationDependencyKind, number> = {
    ...dormant.blockedCounts,
    'terminal-lease': state.sshRemotePtyLeases.filter(
      (lease) => lease.targetId === scope.targetId && lease.state !== 'terminated'
    ).length,
    // Retained recoveries can stay behind; the terminal gate still requires exit.
    'terminal-recovery': conidiadMigrationLeavesBehind(state, scope.targetId)
      ? 0
      : countTerminalRecoveryState(state, scope, sessions)
  }
  return {
    counts,
    totalCount: CONIDIAD_MIGRATION_DEPENDENCY_KINDS.reduce((total, kind) => total + counts[kind], 0),
    names: {
      ...(dormant.blockedSessionItems.length > 0
        ? { 'workspace-session': dormant.blockedSessionItems }
        : {}),
      ...(dormant.runningAutomationItems.length > 0
        ? { 'automation-run': dormant.runningAutomationItems }
        : {})
    }
  }
}

// The terminal gate proves recovery leases exited; hook aliases add no independent terminal ownership.
function countTerminalRecoveryState(
  state: PersistedState,
  scope: ConidiadMigrationSourceScope,
  sessions: ConidiadMigrationSourceSessionInspection
): number {
  return state.migrationUnsupportedPtyEntries.filter(
    (entry) =>
      conidiadMigrationOwnerMatchesScope(entry.worktreeId, scope) ||
      (entry.tabId ? sessions.tabIds.has(entry.tabId) : false) ||
      sessions.ptyIds.has(entry.ptyId) ||
      (entry.paneKey ? paneBelongsToTabs(entry.paneKey, sessions.tabIds) : false)
  ).length
}
