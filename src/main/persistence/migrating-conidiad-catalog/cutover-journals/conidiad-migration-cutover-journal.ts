/** Persist journals in owner-only profile sidecars: older profile schemas drop unknown fields but retain fences, so an in-profile journal could vanish on downgrade. Unreadable journals fail closed. */
import {
  MAX_CONIDIAD_MIGRATION_SOURCE_CUTOVERS,
  isRetainedConidiadMigrationSourceCutover,
  parseConidiadMigrationSourceCutover,
  type ConidiadMigrationSourceCutover
} from '../../../../shared/conidiad-migration/conidiad-migration-source-cutover'
import {
  createMigrationJournalDirectory,
  orderMigrationJournalChain
} from './migration-journal-directory'

class ConidiadMigrationCutoverJournalUnreadableError extends Error {
  constructor(detail: string) {
    super(`The migration journal cannot be read, so the SSH host stays fenced: ${detail}`)
    this.name = 'ConidiadMigrationCutoverJournalUnreadableError'
  }
}

type JournalChangeListener = (userDataPath: string) => void
let journalChangeListener: JournalChangeListener | null = null

export function setConidiadMigrationJournalChangeListener(
  listener: JournalChangeListener | null
): void {
  journalChangeListener = listener
}

const journals = createMigrationJournalDirectory({
  directoryName: 'conidiad-migration-cutovers',
  // A manifest carries catalog rows and dormant session state, never scrollback bytes.
  maxFileBytes: 16 * 1024 * 1024,
  parse: parseConidiadMigrationSourceCutover,
  unreadable: (detail) => new ConidiadMigrationCutoverJournalUnreadableError(detail),
  onChange: (userDataPath) => journalChangeListener?.(userDataPath)
})

export function conidiadMigrationCutoverJournalDirectory(userDataPath: string): string {
  return journals.directory(userDataPath)
}

/** Never skip an unreadable or untrusted journal. */
export function listConidiadMigrationSourceCutovers(
  userDataPath: string
): ConidiadMigrationSourceCutover[] {
  return journals.list(userDataPath)
}

export function findConidiadMigrationSourceCutoverForTarget(
  userDataPath: string,
  sshTargetId: string
): ConidiadMigrationSourceCutover | null {
  const chain = listConidiadMigrationCutoverChainForTarget(userDataPath, sshTargetId)
  return chain.at(-1) ?? null
}

/** Oldest first; throws unless the target's journals form one chain of delta moves. */
export function listConidiadMigrationCutoverChainForTarget(
  userDataPath: string,
  sshTargetId: string
): ConidiadMigrationSourceCutover[] {
  const matches = listConidiadMigrationSourceCutovers(userDataPath).filter(
    (cutover) => cutover.sshTargetId === sshTargetId
  )
  return orderMigrationJournalChain(
    matches,
    (detail) => new ConidiadMigrationCutoverJournalUnreadableError(detail),
    `SSH target ${sshTargetId}`
  )
}

/** Flush before returning so later fence writes always have a durable journal. */
export function writeConidiadMigrationSourceCutover(
  userDataPath: string,
  cutover: ConidiadMigrationSourceCutover
): void {
  const parsed = parseConidiadMigrationSourceCutover(cutover)
  const existing = listConidiadMigrationSourceCutovers(userDataPath)
  // Finished retained cutovers can wait two releases; only in-flight journals count toward the bound.
  const inFlight = existing.filter(
    (entry) => entry.phase !== 'source-retired' && !isRetainedConidiadMigrationSourceCutover(entry)
  )
  if (
    !existing.some((entry) => entry.migrationId === parsed.migrationId) &&
    inFlight.length >= MAX_CONIDIAD_MIGRATION_SOURCE_CUTOVERS
  ) {
    throw new Error('conidiad_migration_cutover_capacity_exceeded')
  }
  journals.write(userDataPath, parsed)
}

export function removeConidiadMigrationSourceCutover(userDataPath: string, migrationId: string): void {
  journals.remove(userDataPath, migrationId)
}

export function removeConidiadMigrationJournalsForDestination(
  userDataPath: string,
  sshTargetId: string,
  environmentId: string
): void {
  for (const cutover of listConidiadMigrationSourceCutovers(userDataPath)) {
    if (cutover.sshTargetId === sshTargetId && cutover.destinationEnvironmentId === environmentId) {
      removeConidiadMigrationSourceCutover(userDataPath, cutover.migrationId)
    }
  }
}
