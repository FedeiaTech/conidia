import { CONIDIAD_MIGRATION_SSH_RELAY_SOURCE_KIND } from '../../../shared/conidiad-migration/conidiad-migration-source-kind'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { collectConidiadMigrationSourceCatalog } from '../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-source-catalog'
import type { Store } from '../../persistence/loading-store/store'
import { createConidiadMigrationManifest } from '../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-migration-manifest-export'
import { IDENTITY_CONIDIAD_MIGRATION_PATH_REWRITER } from '../../persistence/migrating-conidiad-catalog/path-rewrite/conidiad-migration-path-rewrite'
import type {
  ConidiadMigrationSource,
  ConidiadMigrationSourceCutoverPort
} from '../../managed-server/migration/cutover/conidiad-migration-source'
import { assertConidiadMigrationSourceUnchanged } from './conidiad-migration-source-assertions'
import {
  fenceConidiadMigrationSource,
  releaseConidiadMigrationFence,
  resolveConidiadMigrationFence
} from './conidiad-migration-source-fence'
import {
  assessConidiadMigrationTerminals,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from './conidiad-migration-terminal-gate'
import type { SshTargetConidiadClaims } from '../targets/ssh-target-conidiad-claims'
import type { ConidiadMigrationPreflightStore } from '../targets/ssh-target-conidiad-preflight'
import type { ConidiadMigrationPaneLeasePredicate } from './conidiad-migration-bridged-panes'

type SshRelayCutoverDeps = {
  userDataPath: string
  store: ConidiadMigrationPreflightStore
  claims: SshTargetConidiadClaims
  /** Rebuild copied stores for every check so later edits remain visible. */
  freshSource?: () => ConidiadMigrationPreflightStore
  signal?: AbortSignal
}

export function sshRelayMigrationCutoverPort(
  deps: SshRelayCutoverDeps
): ConidiadMigrationSourceCutoverPort {
  return {
    verifyFence: (cutover) =>
      assertConidiadMigrationSourceUnchanged(
        { userDataPath: deps.userDataPath, store: deps.freshSource?.() ?? deps.store },
        cutover
      ),
    releaseFence: (cutover) => releaseConidiadMigrationFence(deps, cutover)
  }
}

export function createSshRelayMigrationSource(
  deps: SshRelayCutoverDeps & {
    store: ConidiadMigrationPreflightStore &
      Pick<Store, 'getSshRemotePtyLeases' | 'markSshRemotePtyLease'>
    target: SshTarget
    /** Every relay endpoint on the host's account; without it exit can never be proven. */
    censusHost?: CensusHostRelayTerminals | null
    isBridgedPaneLease?: ConidiadMigrationPaneLeasePredicate
  }
): ConidiadMigrationSource {
  const { userDataPath, store, target } = deps
  return {
    ...sshRelayMigrationCutoverPort(deps),
    kind: CONIDIAD_MIGRATION_SSH_RELAY_SOURCE_KIND,
    journalKey: target.id,
    collectCatalog: () => collectConidiadMigrationSourceCatalog(store, target),
    exportManifest: (options = {}) =>
      createConidiadMigrationManifest(store, target, {
        ...options,
        rewrite: IDENTITY_CONIDIAD_MIGRATION_PATH_REWRITER
      }),
    assessTerminals: () => assessConidiadMigrationTerminals(store, target.id, deps.censusHost),
    retireProvenExitedTerminals: (proof) => retireProvenExitedLeases(store, target.id, proof),
    resolveFence: () => resolveConidiadMigrationFence(userDataPath, target),
    acquireFence: (args) =>
      fenceConidiadMigrationSource({
        userDataPath,
        store,
        claims: deps.claims,
        targetId: target.id,
        isBridgedPaneLease: deps.isBridgedPaneLease,
        ...args
      })
  }
}
