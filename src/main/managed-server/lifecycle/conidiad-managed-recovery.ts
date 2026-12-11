import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { ConidiadManagedRecoveryResult } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { recoverInterruptedConidiadActivation } from '../activation/conidiad-activation-recovery'
import { managedConidiadSlot, resolveLinkedConidiadContext } from './conidiad-managed-runtime-context'

import { refreshMaintainedConidiadPairing } from './conidiad-maintenance-pairing-refresh'
import type { LifecycleArgs } from './conidiad-managed-lifecycle'
import { withManagedConidiadLifecycle, followLaunchedServerPort } from './conidiad-managed-lifecycle'

export async function recoverManagedConidiadEnvironment(
  userDataPath: string,
  args: LifecycleArgs & { acceptChangedState?: boolean }
): Promise<ConidiadManagedRecoveryResult> {
  return await withManagedConidiadLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedConidiadContext(environment, deployment, args.signal)
      const result = await recoverInterruptedConidiadActivation({
        ...managedConidiadSlot(context, deployment.remotePort, args.signal),
        acceptChangedState: args.acceptChangedState === true
      })
      if (result.outcome !== 'recovered') {
        return result
      }
      const updated = result.readiness
        ? await refreshMaintainedConidiadPairing(userDataPath, environment.id, result.readiness)
        : environment
      if (result.activeVersion) {
        await followLaunchedServerPort(userDataPath, environment.id)
      }
      return {
        outcome: 'recovered',
        resolution: result.resolution,
        activeVersion: result.activeVersion,
        environment: redactRuntimeEnvironment(updated)
      }
    }
  )
}
