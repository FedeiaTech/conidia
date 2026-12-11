import {
  isRetainedConidiadMigrationSourceCutover,
  type ConidiadMigrationSourceCutover
} from '../../../shared/conidiad-migration/conidiad-migration-source-cutover'
import {
  getConidiadSshDeployment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { listConidiadMigrationSourceCutovers } from '../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'

type ConidiadManagedPendingMigration = {
  migrationId: string
  environmentId: string
  name: string
  sshTargetId: string
  phase: ConidiadMigrationSourceCutover['phase']
  startedAt: string
}

/** Unreadable journals must not look like absent migrations. */
export function listPendingManagedConidiadMigrations(
  userDataPath: string
): ConidiadManagedPendingMigration[] {
  return (
    listConidiadMigrationSourceCutovers(userDataPath)
      // Committed/retained journals preserve downgrade recovery, not pending migration work.
      .filter(
        (cutover) =>
          cutover.phase !== 'source-retired' && !isRetainedConidiadMigrationSourceCutover(cutover)
      )
      .map((cutover) => ({
        migrationId: cutover.migrationId,
        environmentId: cutover.destinationEnvironmentId,
        name: cutover.destinationName,
        sshTargetId: cutover.sshTargetId,
        phase: cutover.phase,
        startedAt: cutover.startedAt
      }))
  )
}

export function findIncompleteManagedConidiadMigration(
  userDataPath: string,
  environmentId: string
): ConidiadManagedPendingMigration | null {
  return (
    listPendingManagedConidiadMigrations(userDataPath).find(
      (migration) => migration.environmentId === environmentId
    ) ?? null
  )
}

export function environmentMatchesManagedConidiadCutover(
  environment: KnownRuntimeEnvironment,
  cutover: ConidiadMigrationSourceCutover
): boolean {
  const deployment = getConidiadSshDeployment(environment)
  return (
    environment.id === cutover.destinationEnvironmentId &&
    environment.name === cutover.destinationName &&
    deployment?.sshTargetId === cutover.sshTargetId &&
    deployment.sshTargetGeneration === cutover.sshTargetGeneration
  )
}
