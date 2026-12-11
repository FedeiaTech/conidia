import {
  redactRuntimeEnvironment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'

import type { ConidiadManagedRollbackResult } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { probeActiveConidiadReadiness } from '../activation/conidiad-active-readiness'
import { CURRENT_CONIDIAD_DAEMON_PROTOCOL } from '../activation/conidiad-daemon-protocol-crossing'
import {
  managedConidiadInstallDir,
  managedConidiadSlot,
  resolveLinkedConidiadContext
} from './conidiad-managed-runtime-context'

import { readRemoteConidiadBuildHash } from '../install/conidiad-remote-build-hash'
import { rollbackConidiad } from '../install/conidiad-remote-rollback'
import { collectManagedTerminalCensus } from './conidiad-terminal-census-client'
import { updateTerminalCounts } from '../activation/conidiad-fenced-stop'
import { rollbackLiveChatRefusal } from './conidiad-rollback-admission'
import { findIncompleteManagedConidiadMigration } from './conidiad-managed-migration-status'
import { latestConidiadMigrationInto } from '../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-rollback-mark'
import { refreshMaintainedConidiadPairing } from './conidiad-maintenance-pairing-refresh'

import {
  type LifecycleArgs,
  withManagedConidiadLifecycle,
  followLaunchedServerPort
} from './conidiad-managed-lifecycle'

export async function rollbackManagedConidiadEnvironment(
  userDataPath: string,
  args: LifecycleArgs
): Promise<ConidiadManagedRollbackResult> {
  return await withManagedConidiadLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedConidiadContext(environment, deployment, args.signal)
      const record = context.activationRecord
      const target = record.previous
      if (!target) {
        return {
          outcome: 'refused',
          code: 'conidiad_rollback_no_target',
          reason: 'This server has no previous version to roll back to.'
        }
      }
      const crossing = migrationRollbackRefusal(userDataPath, environment, record.activatedAt)
      if (crossing) {
        return crossing
      }
      const slot = managedConidiadSlot(context, deployment.remotePort, args.signal)
      const targetDir = managedConidiadInstallDir(context, target)
      const { countFirst, ...recount } = updateTerminalCounts((options) =>
        collectManagedTerminalCensus(userDataPath, environment, record, undefined, options)
      )
      // Recount under lock before rollback stop; this initial census closes no admission.
      const census = await countFirst()
      const chats = rollbackLiveChatRefusal(census)
      if (chats) {
        return chats
      }
      // Require idle because this client cannot prove the older build's daemon protocol attaches to live terminals.
      if (census.liveSessions !== 0) {
        return {
          outcome: 'refused',
          code:
            census.liveSessions === null
              ? 'conidiad_rollback_census_unavailable'
              : 'conidiad_rollback_terminals_running',
          reason:
            census.liveSessions === null
              ? 'The server did not answer how many terminals it runs. Retry when it answers.'
              : 'Close the terminals running on this server before rolling it back.'
        }
      }
      const targetBuildHash = await readRemoteConidiadBuildHash(slot, targetDir)
      const result = await rollbackConidiad({
        ...slot,
        record,
        census,
        ...recount,
        targetBuildHash,
        targetDaemonProtocol: CURRENT_CONIDIAD_DAEMON_PROTOCOL
      })
      if (result.outcome !== 'rolled-back') {
        return result
      }
      const readiness = await probeActiveConidiadReadiness(
        { ...slot, remoteInstallDir: targetDir },
        { buildHash: targetBuildHash, fullVersion: result.target }
      )
      const updated = await refreshMaintainedConidiadPairing(userDataPath, environment.id, readiness)
      await followLaunchedServerPort(userDataPath, environment.id)
      return {
        outcome: 'rolled-back',
        environment: redactRuntimeEnvironment(updated),
        activeVersion: result.target,
        discarded: result.discarded
      }
    }
  )
}

/** A post-activation migration is absent from the rollback snapshot; restoring it would discard imported state. */
function migrationRollbackRefusal(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  activatedAt: string | null
): ConidiadManagedRollbackResult | null {
  if (findIncompleteManagedConidiadMigration(userDataPath, environment.id)) {
    return {
      outcome: 'refused',
      code: 'conidiad_rollback_migration_in_progress',
      reason: 'A migration into this server is still running. Finish it before rolling back.'
    }
  }
  const migratedAt = latestConidiadMigrationInto(userDataPath, environment)
  if (migratedAt && (activatedAt === null || Date.parse(activatedAt) < Date.parse(migratedAt))) {
    return {
      outcome: 'refused',
      code: 'conidiad_rollback_crosses_migration',
      reason:
        "The previous version's state predates the projects migrated onto this server; " +
        'rolling back would lose them. Deploy forward instead.'
    }
  }
  return null
}
