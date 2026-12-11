/** Release conversion setups stranded before staging by refused SSH forwarding. Stop any activated slot, unregister, then use undeployed-fence release; source rows remain intact for retry. */
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { removeManagedConidiadEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-conidiad-store'
import { findConidiadMigrationSourceCutoverForTarget } from '../../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import { releaseUndeployedMigrationFence } from '../../../ssh/migration-source/conidiad-migration-source-fence'
import { closeConidiadManagedTunnel } from '../../lifecycle/conidiad-managed-tunnel'
import type { SshTargetConidiadClaims } from '../../../ssh/targets/ssh-target-conidiad-claims'
import { withConidiadActivationLock } from '../../activation/conidiad-activation-lock'
import { withDeactivatedVersionCommitted } from '../../activation/conidiad-activation-record'
import {
  readConidiadActivationRecord,
  writeConidiadActivationRecord
} from '../../activation/conidiad-activation-record-store'
import { managedConidiadSlot } from '../../lifecycle/conidiad-managed-runtime-context'
import { resolveConidiadRemoteContext } from '../../install/conidiad-remote-context'
import { conidiadStopFreedTheHost } from '../../install/conidiad-remote-process-control'
import { conidiadSlotDir, stopConidiadSlot } from '../../activation/conidiad-recovery-slot'

import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../../ssh/targets/ssh-target-registry'
import { errorMessage } from '../../../../shared/errors/error-message'

export async function releaseUnreachableConidiadSetup(args: {
  userDataPath: string
  claims: SshTargetConidiadClaims
  targetId: string
  signal?: AbortSignal
}): Promise<void> {
  const cutover = findConidiadMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Staged/committed destinations require their own evidence before release.
  if (cutover?.phase !== 'source-fenced') {
    return
  }
  const environmentId = cutover.destinationEnvironmentId
  await closeConidiadManagedTunnel(environmentId).catch(() => undefined)
  await stopStrandedConidiad(args.targetId, args.signal).catch((error: unknown) => {
    console.warn(`[conidiad] Could not stop the unreachable setup's server: ${errorMessage(error)}`)
  })
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  // Unregister first so an interrupted release leaves a recoverable undeployed fence.
  if (await isRegistered(environmentId)) {
    await removeManagedConidiadEnvironment(args.userDataPath, environmentId)
  }
  await releaseUndeployedMigrationFence({
    userDataPath: args.userDataPath,
    claims: args.claims,
    targetId: args.targetId,
    isDestinationRegistered: isRegistered,
    signal: args.signal
  })
}

/** Clear active only after proven slot exit; daemon terminals may outlive it. */
async function stopStrandedConidiad(targetId: string, signal?: AbortSignal): Promise<void> {
  const target = getSshTargetRegistryStore()?.getTarget(targetId)
  const connectionManager = getSshConnectionManager()
  if (!target || !connectionManager) {
    return
  }
  const context = await resolveConidiadRemoteContext(
    target,
    await connectionManager.connect(target),
    signal
  )
  if (!context.activationRecord.active) {
    return
  }
  // Port is irrelevant because this recovery never launches a slot.
  const slot = managedConidiadSlot(context, 0, signal)
  await withConidiadActivationLock(
    slot,
    async () => {
      const record = await readConidiadActivationRecord(slot)
      if (!record.active) {
        return
      }
      const stopped = await stopConidiadSlot(slot, conidiadSlotDir(slot, record.active), false)
      if (conidiadStopFreedTheHost(stopped)) {
        await writeConidiadActivationRecord(slot, withDeactivatedVersionCommitted(record))
      }
    },
    () => undefined
  )
}
