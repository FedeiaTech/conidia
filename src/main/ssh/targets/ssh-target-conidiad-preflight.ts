/** Read-only export preflight: catalog rows and representable dormant state can migrate; ownership, live leases and untransferred dependencies block. */
import { isLiveSshPtyLease } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../persistence/loading-store/store'
import type {
  ConidiadMigrationBlocker,
  ConidiadMigrationPreflight
} from '../../../shared/conidiad-migration/conidiad-migration-preflight'
import {
  createConidiadMigrationManifest,
  type ConidiadMigrationExportStore
} from '../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-migration-manifest-export'
import {
  collectTargetCatalogBlockers,
  resolveConidiadPreflightTarget
} from './ssh-target-conidiad-claims'
import { collectUntransferredDependentBlockers } from './ssh-target-conidiad-dependents'
import {
  preservesConidiadMigrationBridgedPanes,
  type ConidiadMigrationPaneLeasePredicate
} from '../migration-source/conidiad-migration-bridged-panes'

export type ConidiadMigrationPreflightStore = ConidiadMigrationExportStore &
  Pick<
    Store,
    'getSshTarget' | 'getSshRemotePtyLeases' | 'inspectConidiadMigrationUntransferredDependencies'
  >

/** `owner` passes the environment's own fence only when its migration journal is on disk. */
export function preflightConidiadMigrationExport(
  store: ConidiadMigrationPreflightStore,
  targetId: string,
  owner?: { environmentId: string; recorded: boolean },
  /** COMPAT(legacy-relay-bridge): leases a bridged proof left running for the bridge. */
  bridgedPtyIds: readonly string[] = []
): ConidiadMigrationPreflight {
  const resolved = resolveConidiadPreflightTarget(store, targetId, owner)
  if ('result' in resolved) {
    return resolved.result
  }
  const { target } = resolved
  const blockers: ConidiadMigrationBlocker[] = [...collectTargetCatalogBlockers(store, target)]
  const terminalLeases = store
    .getSshRemotePtyLeases(targetId)
    .filter((lease) => isLiveSshPtyLease(lease) && !bridgedPtyIds.includes(lease.ptyId))
    .map(({ ptyId, worktreeId, tabId, leafId, state, updatedAt }) => ({
      ptyId,
      worktreeId,
      tabId,
      leafId,
      state,
      updatedAt
    }))
  if (terminalLeases.length > 0) {
    // A relay PTY cannot move to conidiad; its work must finish first.
    blockers.push({
      code: 'conidiad_migration_direct_ssh_terminal_leases',
      category: 'live-or-unverifiable',
      terminalLeases
    })
  }
  blockers.push(
    ...collectUntransferredDependentBlockers(store, createConidiadMigrationManifest(store, target))
  )
  return {
    targetId,
    targetLabel: target.label,
    claimable: !blockers.some(isBlockingConidiadMigrationBlocker),
    blockers
  }
}

/** Confirmed Move anyway can leave saved state, but desktop drafts that cannot be left still block. */
export function leaveBehindClearsConidiadMigrationBlockers(
  store: ConidiadMigrationPreflightStore & Pick<Store, 'createConidiadMigrationLeaveBehindView'>,
  targetId: string,
  bridgedPtyIds: readonly string[] = [],
  isBridgedPaneLease?: ConidiadMigrationPaneLeasePredicate
): boolean {
  const view = store.createConidiadMigrationLeaveBehindView(targetId)
  const preflight = preflightConidiadMigrationExport(
    {
      ...view,
      getSshTarget: (id) => store.getSshTarget(id),
      getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id)
    },
    targetId,
    undefined,
    bridgedPtyIds
  )
  const target = store.getSshTarget(targetId)
  return (
    preflight.claimable &&
    target !== undefined &&
    preservesConidiadMigrationBridgedPanes(
      createConidiadMigrationManifest(view, target).payload,
      store.getSshRemotePtyLeases(targetId),
      bridgedPtyIds,
      isBridgedPaneLease
    )
  )
}

/** Only saved state blocks: a confirmed "Move anyway" may leave it on this desktop. */
export function onlyLeavableConidiadMigrationBlockers(
  blockers: readonly ConidiadMigrationBlocker[]
): boolean {
  const blocking = blockers.filter(isBlockingConidiadMigrationBlocker)
  return (
    blocking.length > 0 &&
    blocking.every((blocker) => blocker.code === 'conidiad_migration_dependent_state')
  )
}

export function isBlockingConidiadMigrationBlocker(blocker: ConidiadMigrationBlocker): boolean {
  return (
    blocker.category !== 'drainable-static-state' &&
    blocker.code !== 'conidiad_migration_saved_port_forwards'
  )
}
