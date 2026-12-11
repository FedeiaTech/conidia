/** Subtract earlier migrations' currently retained rows/state; export only additions. Never merge overlapping old source copies over server-owned state. */
import type {
  ConidiadDeltaMovePreview,
  ConidiadDeltaMoveRow
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import type {
  ConidiadMigrationCatalogPayload,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import {
  isRetainedConidiadMigrationSourceCutover,
  type ConidiadMigrationSourceCutover
} from '../../../../shared/conidiad-migration/conidiad-migration-source-cutover'

import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import { collectConidiadMigrationSourceCatalog } from '../../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-source-catalog'
import { listConidiadMigrationCutoverChainForTarget } from '../../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import {
  createConidiadMigrationManifest,
  conidiadMigrationCatalogIds,
  type ConidiadMigrationCatalogIds
} from '../../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-migration-manifest-export'
import type { ConidiadMigrationSnapshotSource } from '../transfers/conidiad-migration-snapshot-coordinator'
import { collectUntransferredDependentBlockers } from '../../../ssh/targets/ssh-target-conidiad-dependents'
import type { ConidiadMigrationPreflightStore } from '../../../ssh/targets/ssh-target-conidiad-preflight'

export type ConidiadDeltaSourceStore = ConidiadMigrationPreflightStore & ConidiadMigrationSnapshotSource

export function unfinishedConidiadDelta(
  chain: readonly ConidiadMigrationSourceCutover[]
): ConidiadMigrationSourceCutover | null {
  const head = chain.at(-1)
  return head?.supersedesMigrationId &&
    head.phase !== 'source-retired' &&
    !isRetainedConidiadMigrationSourceCutover(head)
    ? head
    : null
}

export function committedConidiadMigrationChain(
  chain: readonly ConidiadMigrationSourceCutover[]
): ConidiadMigrationSourceCutover[] {
  return (unfinishedConidiadDelta(chain) ? chain.slice(0, -1) : chain).filter(
    (cutover) => cutover.phase === 'destination-committed' || cutover.phase === 'source-retired'
  )
}

export function conidiadDeltaSourceStore(
  store: Store,
  target: SshTarget,
  moved: readonly ConidiadMigrationSourceCutover[],
  /** Older interrupted deltas may still include server-owned groups. */
  journaled?: ConidiadMigrationManifest
): ConidiadDeltaSourceStore {
  const ids = conidiadMigrationCatalogIds(moved.map((cutover) => cutover.manifest.payload))
  // Never move projects/groups already owned through earlier links.
  const linked = moved.flatMap((cutover) => cutover.linkedRepositoryIds ?? [])
  const linkedGroups = moved.flatMap((cutover) => cutover.linkedProjectGroupIds ?? [])
  const linkedFolders = moved.flatMap((cutover) => cutover.linkedFolderWorkspaceIds ?? [])
  // New rows reference server-owned groups; exporting retained copies could overwrite newer server edits.
  const serverGroups = new Set([...ids.projectGroupIds, ...linkedGroups])
  const exported = new Set(journaled?.payload.projectGroups.map((group) => group.id))
  return conidiadSourceStoreWithout(
    store,
    target,
    {
      ...ids,
      repositoryIds: new Set([...ids.repositoryIds, ...linked]),
      folderWorkspaceIds: new Set([...ids.folderWorkspaceIds, ...linkedFolders]),
      projectGroupIds: serverGroups
    },
    moved.at(-1)?.destinationEnvironmentId,
    new Set([...serverGroups].filter((id) => !exported.has(id)))
  )
}

export function conidiadSourceStoreWithout(
  store: Store,
  target: SshTarget,
  owned: ConidiadMigrationCatalogIds,
  destinationEnvironmentId: string | undefined,
  /** Groups the server's record wins for: never exported, even while a moving row sits in one. */
  serverGroupIds: ReadonlySet<string> = new Set()
): ConidiadDeltaSourceStore {
  const ownedNow = createConidiadMigrationManifest(store, target, {
    destinationEnvironmentId,
    onlyCatalog: owned
  })
  const view = store.createConidiadMigrationDeltaView(ownedNow)
  return {
    ...view,
    serverOwnedProjectGroupIds: serverGroupIds,
    getSshTarget: (id) => store.getSshTarget(id),
    getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id),
    readConidiadMigrationSourceSnapshotChunk: (...args) =>
      store.readConidiadMigrationSourceSnapshotChunk(...args)
  }
}

export type ConidiadDeltaMovePlan = ConidiadDeltaMovePreview & {
  manifest: ConidiadMigrationManifest
  moved: ConidiadMigrationSourceCutover[]
  head: ConidiadMigrationSourceCutover
  resumes: ConidiadMigrationSourceCutover | null
  source: ConidiadDeltaSourceStore
}

export function planConidiadDeltaMove(
  userDataPath: string,
  store: Store,
  target: SshTarget,
  options: { migrationId?: string; now?: () => Date } = {}
): ConidiadDeltaMovePlan {
  const environmentId = target.conidiadFence?.environmentId
  if (!environmentId || !target.conidiadFence?.sourceChangedAt) {
    throw new Error('conidiad_delta_not_changed')
  }
  const chain = listConidiadMigrationCutoverChainForTarget(userDataPath, target.id)
  const resumes = unfinishedConidiadDelta(chain)
  const moved = committedConidiadMigrationChain(chain)
  const head = chain.at(resumes ? -2 : -1)
  if (
    !head ||
    !isRetainedConidiadMigrationSourceCutover(head) ||
    moved.at(-1)?.migrationId !== head.migrationId
  ) {
    throw new Error('conidiad_delta_no_retained_migration')
  }
  const source = conidiadDeltaSourceStore(store, target, moved, resumes?.manifest)
  const manifest =
    resumes?.manifest ??
    createConidiadMigrationManifest(source, target, {
      migrationId: options.migrationId,
      now: options.now,
      destinationEnvironmentId: environmentId
    })
  const current = collectConidiadMigrationSourceCatalog(store, target)
  return {
    sshTargetId: target.id,
    environmentId,
    added: catalogRows(manifest.payload),
    notReflected: notReflected(
      current,
      moved.map((cutover) => cutover.manifest.payload)
    ),
    blockers: collectUntransferredDependentBlockers(source, manifest),
    manifest,
    moved,
    head,
    resumes,
    source
  }
}

function catalogRows(catalog: ConidiadMigrationCatalogPayload): ConidiadDeltaMoveRow[] {
  return [
    ...catalog.repositories.map((row) => ({
      kind: 'repository' as const,
      id: row.id,
      label: row.displayName
    })),
    ...catalog.folderWorkspaces.map((row) => ({
      kind: 'folder-workspace' as const,
      id: row.id,
      label: row.name
    })),
    ...catalog.projectGroups.map((row) => ({
      kind: 'project-group' as const,
      id: row.id,
      label: row.name
    }))
  ]
}

/** Rows earlier migrations moved that an older build has since changed or removed. */
function notReflected(
  current: ConidiadMigrationCatalogPayload,
  movedPayloads: readonly ConidiadMigrationCatalogPayload[]
): ConidiadDeltaMovePreview['notReflected'] {
  const latestMoved = new Map<string, { row: ConidiadDeltaMoveRow; identity: string }>()
  for (const payload of movedPayloads) {
    for (const row of catalogRows(payload)) {
      latestMoved.set(`${row.kind}:${row.id}`, { row, identity: identityOf(payload, row) })
    }
  }
  const currentByKey = new Map(
    catalogRows(current).map((row) => [`${row.kind}:${row.id}`, identityOf(current, row)])
  )
  const edited: ConidiadDeltaMoveRow[] = []
  const removed: ConidiadDeltaMoveRow[] = []
  for (const [key, moved] of latestMoved) {
    const identity = currentByKey.get(key)
    if (identity === undefined) {
      removed.push(moved.row)
    } else if (identity !== moved.identity) {
      edited.push(moved.row)
    }
  }
  return { edited, removed }
}

function identityOf(catalog: ConidiadMigrationCatalogPayload, row: ConidiadDeltaMoveRow): string {
  switch (row.kind) {
    case 'repository': {
      const repo = catalog.repositories.find((entry) => entry.id === row.id)
      return `${repo?.path}\0${repo?.displayName}`
    }
    case 'folder-workspace': {
      const folder = catalog.folderWorkspaces.find((entry) => entry.id === row.id)
      return `${folder?.folderPath}\0${folder?.name}`
    }
    case 'project-group':
      return catalog.projectGroups.find((entry) => entry.id === row.id)?.name ?? ''
  }
}
