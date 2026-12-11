import { encodePairingOffer } from '../../../shared/remote-runtime/pairing/pairing'
import {
  getPreferredPairingOffer,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { disconnectRegisteredSshTarget } from '../../ipc/ssh/ssh-session-teardown'
import type { ConidiadMigrationDestinationCatalog } from '../migration/cutover/conidiad-migration-cutover-coordinator'
import {
  abortRemoteConidiadMigrationCatalog,
  commitRemoteConidiadMigrationCatalog,
  readRemoteConidiadMigrationCatalogState,
  stageRemoteConidiadMigrationCatalog
} from '../migration/catalog/conidiad-migration-catalog-client'
import {
  listRemoteConidiadRepositories,
  type ConidiadServerRepository
} from '../migration/linking/conidiad-server-repositories'
import {
  stageRemoteConidiadMigrationBlobChunk,
  stageRemoteConidiadMigrationSnapshotChunk
} from '../migration/transfers/conidiad-migration-chunk-client'
import { readRemoteConidiadMigrationCapabilities } from '../migration/catalog/conidiad-migration-capabilities-client'
import { abortRemoteConidiadMigrationCatalogByReference } from '../migration/catalog/conidiad-migration-catalog-reference-client'
import {
  enableRemoteConidiadAutomation,
  type EnableServerAutomation
} from '../../persistence/migrating-conidiad-catalog/retained-source/conidiad-migration-moved-automations'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'
import type { ConidiadManagedConversionArgs } from './conidiad-runtime-conversion'

import {
  listRemoteConidiadFolderCatalog,
  type ConidiadServerFolderCatalog
} from '../migration/linking/conidiad-server-folder-workspaces'

export function conidiadMigrationDestinationFor(
  environment: KnownRuntimeEnvironment
): ConidiadMigrationDestinationCatalog {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return {
    readState: (manifest) => readRemoteConidiadMigrationCatalogState(pairingCode, manifest, options),
    stage: (manifest) => stageRemoteConidiadMigrationCatalog(pairingCode, manifest, options),
    commit: (manifest) => commitRemoteConidiadMigrationCatalog(pairingCode, manifest, options),
    abort: (manifest) => abortRemoteConidiadMigrationCatalog(pairingCode, manifest, options),
    abortByReference: (manifest) =>
      abortRemoteConidiadMigrationCatalogByReference(pairingCode, manifest, options),
    stageChunk: (request) => stageRemoteConidiadMigrationSnapshotChunk(pairingCode, request, options),
    readCapabilities: () => readRemoteConidiadMigrationCapabilities(pairingCode, options),
    stageBlobChunk: (request) => stageRemoteConidiadMigrationBlobChunk(pairingCode, request, options)
  }
}

export function conidiadServerRepositoriesFor(
  environment: KnownRuntimeEnvironment
): Promise<ConidiadServerRepository[]> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteConidiadRepositories(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function conidiadServerFolderCatalogFor(
  environment: KnownRuntimeEnvironment
): Promise<ConidiadServerFolderCatalog> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteConidiadFolderCatalog(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function conidiadServerAutomationEnablerFor(
  environment: KnownRuntimeEnvironment
): EnableServerAutomation {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return (automation) => enableRemoteConidiadAutomation(pairingCode, automation, options)
}

export function conversionCollaborators(): Pick<
  ConidiadManagedConversionArgs,
  | 'destinationFor'
  | 'serverRepositoriesFor'
  | 'serverFolderCatalogFor'
  | 'serverAutomationEnablerFor'
  | 'censusHost'
  | 'isBridgedPaneLease'
  | 'releaseDirectSession'
> {
  return {
    destinationFor: conidiadMigrationDestinationFor,
    serverRepositoriesFor: conidiadServerRepositoriesFor,
    serverFolderCatalogFor: conidiadServerFolderCatalogFor,
    serverAutomationEnablerFor: conidiadServerAutomationEnablerFor,
    censusHost: (target) => censusHostRelayTerminalsFor(target)(),
    isBridgedPaneLease: isBridgeableLease,
    releaseDirectSession: disconnectRegisteredSshTarget
  }
}
