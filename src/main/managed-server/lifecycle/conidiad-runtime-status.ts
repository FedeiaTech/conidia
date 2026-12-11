import type { ConidiadManagedRuntimeStatus } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import type { ConidiadActivationTransaction } from '../activation/conidiad-activation-transaction'
import { readConidiadActivationTransaction } from '../activation/conidiad-activation-transaction-store'
import {
  requireManagedConidiadEnvironment,
  resolveLinkedConidiadContext
} from './conidiad-managed-runtime-context'
import { currentManagedConidiadUpdateDeferral } from './conidiad-managed-update-deferrals'
import { findIncompleteManagedConidiadMigration } from './conidiad-managed-migration-status'
import { collectManagedTerminalCensus } from './conidiad-terminal-census-client'
import { UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { bundledManagedConidiadVersion } from './conidiad-managed-auto-update'
import { availableManagedConidiadUpdate } from './conidiad-managed-update-decision'

/** Read host records without repairing them. */
export async function getManagedConidiadRuntimeStatus(
  userDataPath: string,
  selector: string,
  signal?: AbortSignal,
  options: { terminalCensus?: boolean } = {}
): Promise<ConidiadManagedRuntimeStatus> {
  const { environment, deployment } = await requireManagedConidiadEnvironment(userDataPath, selector)
  const { status, record, serverTarget } = await runTargetLifecycle(
    deployment.sshTargetId,
    async () => {
      const context = await resolveLinkedConidiadContext(environment, deployment, signal)
      const record = context.activationRecord
      const transaction = await readConidiadActivationTransaction({
        conn: context.connection,
        host: context.host,
        remoteHome: context.remoteHome,
        signal
      })
      const status: ConidiadManagedRuntimeStatus = {
        environmentId: environment.id,
        sshTargetId: context.target.id,
        activeVersion: record.active,
        activeAppVersion: record.active ? (record.activeAppVersion ?? null) : null,
        previousVersion: record.previous,
        activatedAt: record.activatedAt,
        rollbackAvailable: Boolean(record.previous && record.snapshot),
        recovery: transaction ? managedRecoveryStatus(transaction) : null,
        terminals:
          options.terminalCensus === false
            ? UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
            : await collectManagedTerminalCensus(userDataPath, environment, record),
        migration: migrationStatus(userDataPath, environment.id),
        deferredUpdate: currentManagedConidiadUpdateDeferral(environment.id, record)
      }
      return { status, record, serverTarget: context.serverTarget }
    }
  )
  // Outside the host queue: hashing the local template must not hold up host actions.
  // A local template fault hides only the offer, never the host's status.
  const candidateVersion = await bundledManagedConidiadVersion(serverTarget).catch(() => null)
  return {
    ...status,
    availableUpdate: availableManagedConidiadUpdate({
      record,
      candidateVersion,
      appVersion: getAppEnvironment().getVersion(),
      deferredCandidateVersion: status.deferredUpdate?.candidateVersion ?? null
    })
  }
}

function managedRecoveryStatus(
  transaction: ConidiadActivationTransaction
): NonNullable<ConidiadManagedRuntimeStatus['recovery']> {
  switch (transaction.operation) {
    case 'activate':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.candidateVersion,
        startedAt: transaction.startedAt
      }
    case 'rollback':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.targetVersion,
        startedAt: transaction.startedAt
      }
    case 'decommission':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.activeVersion,
        startedAt: transaction.startedAt
      }
  }
}

function migrationStatus(
  userDataPath: string,
  environmentId: string
): ConidiadManagedRuntimeStatus['migration'] {
  const migration = findIncompleteManagedConidiadMigration(userDataPath, environmentId)
  return migration
    ? { migrationId: migration.migrationId, phase: migration.phase, startedAt: migration.startedAt }
    : null
}
