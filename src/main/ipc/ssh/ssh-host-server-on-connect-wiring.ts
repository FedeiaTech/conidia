import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  getManagedConidiadFenceEnvironmentId,
  managedConidiadServerName
} from '../../../shared/remote-runtime/ssh/managed-conidiad-ssh-owner'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { findConidiadMigrationSourceCutoverForTarget } from '../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import { abandonConidiadConversion } from '../../managed-server/migration/cutover/conidiad-conversion-abandon'
import { retainConidiadMigrationSource } from '../../persistence/migrating-conidiad-catalog/retained-source/conidiad-migration-source-retention'
import { enableMovedConidiadAutomationsForTarget } from '../../persistence/migrating-conidiad-catalog/retained-source/conidiad-migration-moved-automations'
import { hasConidiadTemplate } from '../../conidiad/artifact-slots/conidiad-artifact-materializer'
import { isConidiadHostUnavailableFixableOnHost } from '../../conidiad/diagnostics/conidiad-host-unavailable'
import { managedServerUpdateDeps } from '../../ssh/host-server/managed-server-update-deps'
import { ensureConidiadManagedTunnel } from '../../managed-server/lifecycle/conidiad-managed-tunnel'
import { verifyConidiadManagedServing } from '../../managed-server/lifecycle/conidiad-managed-serving-verify'
import { convertSshTargetToManagedConidiad } from '../../managed-server/lifecycle/conidiad-runtime-conversion'
import {
  conidiadMigrationDestinationFor,
  conidiadServerAutomationEnablerFor,
  conidiadServerFolderCatalogFor,
  conidiadServerRepositoriesFor
} from '../../managed-server/lifecycle/conidiad-runtime-conversion-wiring'
import { createManagedConidiadEnvironment } from '../../managed-server/lifecycle/conidiad-runtime-deployment'
import type { HostServerOnConnectDeps } from '../../ssh/host-server/ssh-host-server-on-connect'
import {
  censusSshHostRelaysBeforeSession,
  relayTerminalsOnConnect
} from '../../ssh/legacy-relay/endpoints/ssh-host-relay-terminals-on-connect'
import { requireManagedConidiadInfrastructure } from '../../managed-server/lifecycle/conidiad-managed-runtime-context'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { setSshHostServerStatus } from '../../ssh/host-server/ssh-host-server-status'
import { getSshTargetRegistryStore } from '../../ssh/targets/ssh-target-registry'
import { releaseUnreachableConidiadSetup } from '../../managed-server/migration/cutover/conidiad-unreachable-setup-release'
import { broadcastSshState } from './ssh-renderer-broadcast'
import { connectInFlight } from './ssh-connect-attempt-registry'
import { startLegacyRelayBridge } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-registry'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'

export function hostServerOnConnectDeps(userDataPath: string): HostServerOnConnectDeps {
  const registry = getSshTargetRegistryStore()!
  const claims = registry.getConidiadRuntimeClaims()
  const store = registry.getConidiadMigrationSource()
  const appVersion = getAppEnvironment().getVersion()
  const isRegistered = async (environmentId: string): Promise<boolean> =>
    (await listEnvironments(userDataPath)).some((entry) => entry.id === environmentId)
  return {
    // A fence alone may be unfinished setup; only registered servers count.
    managedEnvironmentId: async (target) => {
      const environmentId = getManagedConidiadFenceEnvironmentId(target)
      return environmentId && (await isRegistered(environmentId)) ? environmentId : null
    },
    ensureTunnel: async (environmentId) => {
      await ensureConidiadManagedTunnel(userDataPath, environmentId)
    },
    ensureServing: (environmentId) => verifyConidiadManagedServing(userDataPath, environmentId),
    retainCommittedSource: async (target) => {
      const head = findConidiadMigrationSourceCutoverForTarget(userDataPath, target.id)
      if (head?.phase !== 'destination-committed') {
        return 0
      }
      await retainConidiadMigrationSource(userDataPath, head.migrationId, store)
      // Retry what earlier connects could not reach the server to re-enable.
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === head.destinationEnvironmentId
      )
      return environment
        ? enableMovedConidiadAutomationsForTarget(
            userDataPath,
            target.id,
            conidiadServerAutomationEnablerFor(environment)
          )
        : 0
    },
    hasTemplate: hasConidiadTemplate,
    recordedUnavailable: (target) =>
      target.managedServerUnavailable?.appVersion === appVersion
        ? target.managedServerUnavailable.reason
        : null,
    recordUnavailable: (target, reason) => {
      if (!isConidiadHostUnavailableFixableOnHost(reason)) {
        registry.updateTarget(target.id, { managedServerUnavailable: { reason, appVersion } })
      }
    },
    ...managedServerUpdateDeps(userDataPath),
    isEmptyHost: (target) => {
      // An interrupted empty-host deploy passes its own claim, recorded by its provisioning intent.
      const environmentId = getManagedConidiadFenceEnvironmentId(target)
      return claims.preflight(
        target.id,
        environmentId
          ? { environmentId, recorded: target.conidiadProvisioning !== undefined }
          : undefined
      ).claimable
    },
    relayTerminals: (target) =>
      relayTerminalsOnConnect({
        store,
        targetId: target.id,
        censusHost: async () =>
          censusSshHostRelaysBeforeSession(
            await requireManagedConidiadInfrastructure().connectionManager.connect(target),
            target.id
          )
      }),
    deploy: (target) =>
      createManagedConidiadEnvironment(userDataPath, {
        name: target.conidiadProvisioning?.name ?? managedConidiadServerName(target),
        sshTargetId: target.id
      }),
    convert: async (target, hostProof) => {
      // COMPAT(legacy-relay-bridge): find the panes old relays still run before the tabs remount.
      if (hostProof?.bridged) {
        await startLegacyRelayBridge(target.id)
      }
      const converted = await convertSshTargetToManagedConidiad(userDataPath, {
        sshTargetId: target.id,
        name: managedConidiadServerName(target),
        // The connect's own census already answered; a conversion before any session reuses it.
        censusHost: (host) =>
          hostProof ? Promise.resolve(hostProof) : censusHostRelayTerminalsFor(host)(),
        isBridgedPaneLease: isBridgeableLease,
        // Releasing the direct session here would cancel the connect that requested conversion.
        destinationFor: conidiadMigrationDestinationFor,
        serverRepositoriesFor: conidiadServerRepositoriesFor,
        serverFolderCatalogFor: conidiadServerFolderCatalogFor,
        serverAutomationEnablerFor: conidiadServerAutomationEnablerFor
      })
      // A quiet retry's refusal is not the user's attempt, so it keeps their consent.
      const quiet = connectInFlight.get(target.id)?.quiet?.active === true
      if (converted.outcome === 'converted' || (converted.outcome === 'refused' && !quiet)) {
        // Move-anyway consent covers one attempt; retain it on failure so held-fence verification can resume.
        registry.updateTarget(target.id, { managedServerLeaveBehind: undefined })
      }
      return converted
    },
    abandonDeploy: async (target) => {
      const environmentId =
        getManagedConidiadFenceEnvironmentId(target) ??
        getManagedConidiadFenceEnvironmentId(registry.getTarget(target.id))
      if (environmentId && !(await isRegistered(environmentId))) {
        claims.release(target.id, environmentId)
        await claims.flush()
      }
    },
    hasUnfinishedConversion: (target) => {
      const head = findConidiadMigrationSourceCutoverForTarget(userDataPath, target.id)
      return (
        head !== null &&
        !head.supersedesMigrationId &&
        (head.phase === 'source-fenced' || head.phase === 'destination-staged')
      )
    },
    abandonConversion: async (target) => {
      await abandonConidiadConversion({
        userDataPath,
        store,
        claims,
        targetId: target.id,
        destinationFor: conidiadMigrationDestinationFor
      })
    },
    isFencedBeforeStaging: (target) =>
      findConidiadMigrationSourceCutoverForTarget(userDataPath, target.id)?.phase ===
      'source-fenced',
    releaseUnreachableSetup: (target) =>
      releaseUnreachableConidiadSetup({ userDataPath, claims, targetId: target.id }),
    progress: (target, phase) => {
      // Cancelled decisions keep running; their progress must not revive connection status.
      const attempt = connectInFlight.get(target.id)
      if (!attempt || attempt.quiet?.active) {
        return
      }
      setSshHostServerStatus(target.id, { kind: 'setting-up', phase })
      broadcastSshState(target.id, {
        targetId: target.id,
        status: 'connecting',
        error: null,
        reconnectAttempt: 0
      })
    }
  }
}
