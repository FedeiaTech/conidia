import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import type { Automation } from '../automations/automation-definition'
import type { AutomationRun } from '../automations/history/automation-run'
import type { ConidiadMigrationManifestVersion } from './conidiad-migration-manifest-validation'
import type { ProjectGroup } from '../project/groups/project-group-types'
import type { Repo } from '../repository/repo-types'
import type { SparsePreset } from '../worktree/create-types'
import type { WorkspaceLineage, WorktreeLineage } from '../worktree/lineage-types'
import type { WorktreeMeta } from '../worktree/meta-types'
import type { RetiredNameRegistry } from '../worktree/naming/retired-name-registry'
import type { WorkspaceSessionState } from '../workspace-session/workspace-session-state-types'
import type { ConidiadMigrationClientStatePayload } from './conidiad-migration-client-state'
import type {
  ConidiadMigrationSnapshotUploadState,
  ConidiadMigrationTerminalScrollbackSnapshot
} from './conidiad-migration-scrollback'
import type { ConidiadMigrationBlobUploadState } from './conidiad-migration-blob-transfer'

import { isRecord } from './conidiad-migration-manifest-fields'

/** The relay-era SSH source: on the wire it never carries `kind` (see conidiad-migration-source-kind). */
export type ConidiadMigrationSshManifestSource = {
  sshTargetId: string
  sshTargetGeneration: number | null
  targetLabel: string
}

/** Explicit desktop WSL project scope prevents destination path inference; generation orders delta moves. */
export type ConidiadMigrationLocalWslManifestSource = {
  kind: 'local-wsl'
  distro: string
  /** The distro's registry id, when known: a re-registered distro of the same name is another one. */
  distroGuid?: string
  scopeRepoIds: string[]
  scopeFolderWorkspaceIds: string[]
  generation: number
}

export type ConidiadMigrationManifestSource =
  | ConidiadMigrationSshManifestSource
  | ConidiadMigrationLocalWslManifestSource

export type ConidiadMigrationCatalogPayload = {
  repositories: Repo[]
  projectGroups: ProjectGroup[]
  folderWorkspaces: FolderWorkspace[]
  dormantState?: ConidiadMigrationDormantStatePayload
}

export type ConidiadMigrationDormantWorktreeMeta = {
  sourceKey: string
  worktreeId: string
  meta: WorktreeMeta
}

export type ConidiadMigrationDormantWorktreeLineage = {
  sourceKey: string
  worktreeId: string
  lineage: WorktreeLineage
}

export type ConidiadMigrationDormantWorkspaceLineage = {
  sourceKey: string
  childWorkspaceKey: string
  lineage: WorkspaceLineage
}

export type ConidiadMigrationDormantRetiredNames = {
  repoId: string
  registry: RetiredNameRegistry
}

export type ConidiadMigrationDormantRetirementNamespace = {
  sourceNamespaceKeys: string[]
  namespaceKey: string
  registry: RetiredNameRegistry
}

export type ConidiadMigrationAutomationRunHistoryRef = {
  sha256: string
  byteLength: number
}

export type ConidiadMigrationDormantStatePayload = {
  version: 1
  worktreeMeta: ConidiadMigrationDormantWorktreeMeta[]
  worktreeLineage: ConidiadMigrationDormantWorktreeLineage[]
  workspaceLineage: ConidiadMigrationDormantWorkspaceLineage[]
  sparsePresets: SparsePreset[]
  retiredWorktreeNames: ConidiadMigrationDormantRetiredNames[]
  retiredWorktreeNamespaces: ConidiadMigrationDormantRetirementNamespace[]
  workspaceSession?: WorkspaceSessionState
  terminalScrollbackSnapshots?: ConidiadMigrationTerminalScrollbackSnapshot[]
  automations?: Automation[]
  /** Inline runs, as older desktops send them; never alongside `automationRunHistory`. */
  automationRuns?: AutomationRun[]
  /** Digest of the runs sent as an `automation-run-history` blob, so history never bounds the manifest. */
  automationRunHistory?: ConidiadMigrationAutomationRunHistoryRef
  /** Client-owned durable intent projected to the destination authority. */
  clientState?: ConidiadMigrationClientStatePayload
}

export type ConidiadMigrationManifest = {
  version: ConidiadMigrationManifestVersion
  migrationId: string
  createdAt: string
  source: ConidiadMigrationManifestSource
  payload: ConidiadMigrationCatalogPayload
  /** Destination runtime identity used to re-key desktop routing after commit. */
  destinationEnvironmentId?: string
  manifestSha256: string
}

export type ConidiadMigrationImportReceipt = {
  version: ConidiadMigrationManifestVersion
  migrationId: string
  manifestSha256: string
  source: ConidiadMigrationManifestSource
  importedAt: string
  repositoryIds: string[]
  projectGroupIds: string[]
  folderWorkspaceIds: string[]
}

export type ConidiadMigrationStagedCatalog = {
  version: ConidiadMigrationManifestVersion
  manifest: ConidiadMigrationManifest
  stagedAt: string
}

export type ConidiadMigrationCatalogState =
  | {
      state: 'absent'
      migrationId: string
      manifestSha256: string
    }
  | {
      state: 'staged'
      migrationId: string
      manifestSha256: string
      stagedAt: string
      snapshotUploads?: ConidiadMigrationSnapshotUploadState[]
      /** Blobs staged so far; absent from hosts without the blob channel. */
      blobUploads?: ConidiadMigrationBlobUploadState[]
    }
  | {
      state: 'committed'
      migrationId: string
      manifestSha256: string
      receipt: ConidiadMigrationImportReceipt
    }

export type ConidiadMigrationCatalogAbortResult = ConidiadMigrationCatalogState & {
  aborted: boolean
  durableAbsent?: true
}

export type ConidiadMigrationCatalogReference = Pick<
  ConidiadMigrationManifest,
  'migrationId' | 'manifestSha256'
>

/** An abort by reference: no receipt, since an evicted one is rebuilt only from the manifest. */
export type ConidiadMigrationCatalogReferenceAbortResult = ConidiadMigrationCatalogReference & {
  state: 'absent' | 'committed'
  aborted: boolean
  durableAbsent?: true
  /** The receipt was flushed before this answer; older hosts never send it. */
  durableCommitted?: true
}

export function conidiadMigrationManifestHashInput(
  manifest: Omit<ConidiadMigrationManifest, 'manifestSha256'>
): string {
  return serializeConidiadMigrationValue(manifest)
}

export function serializeConidiadMigrationValue(value: unknown): string {
  return JSON.stringify(canonicalizeJsonValue(value))
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue)
  }
  if (!isRecord(value)) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, entry]) => [key, canonicalizeJsonValue(entry)])
  )
}
