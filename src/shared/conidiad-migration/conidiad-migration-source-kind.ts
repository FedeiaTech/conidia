/** Legacy SSH omits source.kind to preserve signed bytes/digests. Other kinds must set kind and omit sshTargetId:
 * older destinations strip unknown fields, then fail parsing instead of importing a non-SSH source as SSH. */
import type {
  ConidiadMigrationLocalWslManifestSource,
  ConidiadMigrationManifestSource,
  ConidiadMigrationSshManifestSource
} from './conidiad-migration-manifest'
import { CONIDIAD_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY } from '../remote-runtime/protocol/conidiad-runtime-capabilities'

export const CONIDIAD_MIGRATION_SSH_RELAY_SOURCE_KIND = 'ssh-relay' as const

/** Non-SSH kinds and the destination capability that proves a destination parses each one. */
export const CONIDIAD_MIGRATION_SOURCE_KIND_CAPABILITIES = {
  'local-wsl': CONIDIAD_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY
} as const

export type ConidiadMigrationNonSshSourceKind = keyof typeof CONIDIAD_MIGRATION_SOURCE_KIND_CAPABILITIES
export type ConidiadMigrationSourceKind =
  | typeof CONIDIAD_MIGRATION_SSH_RELAY_SOURCE_KIND
  | ConidiadMigrationNonSshSourceKind

export const CONIDIAD_MIGRATION_SOURCE_KIND_UNKNOWN = 'conidiad_migration_source_kind_unknown'

/** A manifest source as it travels: this build may not know every field a newer peer signed. */
export type ConidiadMigrationWireSource = Readonly<Record<string, unknown>>

export function conidiadMigrationManifestSourceKind(
  source: ConidiadMigrationWireSource
): ConidiadMigrationSourceKind {
  if (source.kind === undefined) {
    return CONIDIAD_MIGRATION_SSH_RELAY_SOURCE_KIND
  }
  // An explicit 'ssh-relay' is refused too: SSH has exactly one encoding, so one digest.
  if (isNonSshSourceKind(source.kind)) {
    return source.kind
  }
  throw new Error(CONIDIAD_MIGRATION_SOURCE_KIND_UNKNOWN)
}

function isNonSshSourceKind(kind: unknown): kind is ConidiadMigrationNonSshSourceKind {
  return typeof kind === 'string' && Object.hasOwn(CONIDIAD_MIGRATION_SOURCE_KIND_CAPABILITIES, kind)
}

/** The capability a destination must advertise before it may see this source; null for SSH. */
export function requiredConidiadMigrationSourceCapability(
  source: ConidiadMigrationWireSource
): string | null {
  const kind = conidiadMigrationManifestSourceKind(source)
  return kind === CONIDIAD_MIGRATION_SSH_RELAY_SOURCE_KIND
    ? null
    : CONIDIAD_MIGRATION_SOURCE_KIND_CAPABILITIES[kind]
}

export function isConidiadMigrationLocalWslSource(
  source: ConidiadMigrationManifestSource
): source is ConidiadMigrationLocalWslManifestSource {
  return 'kind' in source && source.kind === 'local-wsl'
}

/** For the SSH conversion's own steps: a WSL manifest reaching them is a bug, never a fallback. */
export function requireConidiadMigrationSshSource(
  source: ConidiadMigrationManifestSource
): ConidiadMigrationSshManifestSource {
  if (isConidiadMigrationLocalWslSource(source)) {
    throw new Error('conidiad_migration_source_not_ssh')
  }
  return source
}
