/** IPC for a host an older build changed after conversion: move its newer projects, or keep the server's. */
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  ConidiadDeltaMovePreview,
  ConidiadDeltaMoveResult
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { requireManagedConidiadInfrastructure } from '../../../managed-server/lifecycle/conidiad-managed-runtime-context'
import { ensureConidiadManagedTunnel } from '../../../managed-server/lifecycle/conidiad-managed-tunnel'
import {
  keepConidiadServerVersion,
  runConidiadDeltaMove
} from '../../../managed-server/migration/cutover/conidiad-migration-delta-move'
import { planConidiadDeltaMove } from '../../../managed-server/migration/cutover/conidiad-migration-delta-plan'
import { censusHostRelayTerminalsFor } from '../../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import {
  conidiadMigrationDestinationFor,
  conidiadServerAutomationEnablerFor
} from '../../../managed-server/lifecycle/conidiad-runtime-conversion-wiring'
import { enableMovedConidiadAutomationsForTarget } from '../../../persistence/migrating-conidiad-catalog/retained-source/conidiad-migration-moved-automations'
import { requiredString } from './conidiad-runtime-lifecycle-handlers'
import { publishResolvedChangedHostStatus } from './runtime-environment-managed-tunnel'
import { runTargetLifecycle } from '../../ssh/ssh-target-lifecycle-queue'

export function registerConidiadDeltaMoveHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:previewConidiadDeltaMove',
    (_event, args: { sshTargetId: string }): ConidiadDeltaMovePreview => {
      const { store, target } = requireChangedHost(args)
      const plan = planConidiadDeltaMove(getUserDataPath(), store, target)
      const { sshTargetId, environmentId, added, notReflected, blockers } = plan
      return { sshTargetId, environmentId, added, notReflected, blockers }
    }
  )
  ipc.handle(
    'runtimeEnvironments:moveConidiadDelta',
    async (_event, args: { sshTargetId: string }): Promise<ConidiadDeltaMoveResult> => {
      const userDataPath = getUserDataPath()
      const { store, claims, target } = requireChangedHost(args)
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === target.conidiadFence?.environmentId
      )
      if (!environment) {
        throw new Error('This host’s Conidia server is no longer registered.')
      }
      const result = await runConidiadDeltaMove({
        userDataPath,
        store,
        claims,
        target,
        environment,
        connectDestination: async () =>
          conidiadMigrationDestinationFor(
            await ensureConidiadManagedTunnel(userDataPath, environment.id)
          ),
        censusHost: censusHostRelayTerminalsFor(target),
        runTargetLifecycle
      })
      if (result.outcome === 'moved') {
        // Tunnel repair may have re-paired the server; read its current credentials.
        const paired = (await listEnvironments(userDataPath)).find(
          (entry) => entry.id === environment.id
        )
        const automationsLeftDisabled = await enableMovedConidiadAutomationsForTarget(
          userDataPath,
          target.id,
          conidiadServerAutomationEnablerFor(paired ?? environment)
        ).catch((error: unknown) => {
          console.warn('[ssh] Could not re-enable moved automations:', error)
          return 0
        })
        publishResolvedChangedHostStatus(target, environment.id, automationsLeftDisabled)
      }
      return result
    }
  )
  ipc.handle(
    'runtimeEnvironments:keepConidiadServerVersion',
    async (_event, args: { sshTargetId: string }): Promise<void> => {
      const { store, claims, target, environmentId } = requireChangedHost(args)
      await runTargetLifecycle(target.id, () =>
        keepConidiadServerVersion({ userDataPath: getUserDataPath(), store, claims, target })
      )
      publishResolvedChangedHostStatus(target, environmentId)
    }
  )
}

function requireChangedHost(args: { sshTargetId: string } | undefined) {
  const sshTargetId = requiredString(args?.sshTargetId, 'SSH target')
  const { targetStore, claims } = requireManagedConidiadInfrastructure()
  const store = targetStore.getConidiadMigrationSource()
  const target = store.getSshTarget(sshTargetId)
  if (!target?.conidiadFence?.sourceChangedAt) {
    throw new Error('This SSH host has no changes from an older Conidia to resolve.')
  }
  return { store, claims, target, environmentId: target.conidiadFence.environmentId }
}
