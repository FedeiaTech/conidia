/** A slot this connect uploaded whose candidate then failed its start check is deleted, so the next connect re-uploads it instead of relaunching the same broken bytes. */
import { readConidiadActivationRecord } from '../../managed-server/activation/conidiad-activation-record-store'
import { conidiadGcPinnedDirNames } from '../../managed-server/activation/conidiad-activation-record'
import {
  probeConidiadSlotReadiness,
  provenLiveDaemonVersion
} from '../../managed-server/lifecycle/conidiad-managed-version-gc'
import { withConidiadActivationLock } from '../../managed-server/activation/conidiad-activation-lock'
import { removeRemoteInstallVersionDir } from '../../managed-server/install/remote-install-gc'
import {
  CONIDIAD_INSTALL_MODEL,
  remoteInstallDirName
} from '../../managed-server/install/remote-install-model'
import { readConidiadGcTransactionPins } from '../../managed-server/activation/conidiad-gc-transaction-pins'
import {
  conidiadSlotDir,
  type ConidiadSlotOptions
} from '../../managed-server/activation/conidiad-recovery-slot'
import type { ConidiadDeployResult } from '../../managed-server/install/conidiad-remote-deploy'
import { isWslConidiadSlotInUse } from './wsl-conidiad-slot-process-probe'

export async function removeFailedFreshWslConidiadInstall(
  slot: ConidiadSlotOptions,
  deployed: ConidiadDeployResult
): Promise<void> {
  if (
    deployed.outcome !== 'installed-not-activated' ||
    !deployed.startCheckFailed ||
    !deployed.freshlyInstalled
  ) {
    return
  }
  const version = deployed.fullVersion
  try {
    // Under the activation fence, so no activator can preflight or launch this slot meanwhile.
    const outcome = await withConidiadActivationLock(
      slot,
      async () => {
        if (!(await mayRemove(slot, version))) {
          return 'pinned'
        }
        const removed = await removeRemoteInstallVersionDir(
          slot.conn,
          CONIDIAD_INSTALL_MODEL,
          conidiadSlotDir(slot, version),
          slot.host,
          { isDirLive: (dir) => isWslConidiadSlotInUse(slot, dir) }
        )
        return removed ? 'removed' : 'in-use'
      },
      () => 'fenced'
    )
    console.warn(
      outcome === 'removed'
        ? `[wsl-conidiad] Removed conidiad ${version}, which failed its start check after install.`
        : `[wsl-conidiad] Kept failed conidiad ${version} (${outcome}): it may still be in use.`
    )
  } catch (error) {
    // The connect already failed; a cleanup error must not replace its reason.
    console.warn(`[wsl-conidiad] Could not remove failed conidiad ${version}:`, error)
  }
}

/** The GC's pins: active, rollback target, the active daemon's build and any journaled slot. */
async function mayRemove(slot: ConidiadSlotOptions, version: string): Promise<boolean> {
  const dirName = remoteInstallDirName(CONIDIAD_INSTALL_MODEL, version)
  const record = await readConidiadActivationRecord(slot)
  // Nothing active serves terminals; a daemon the rejected candidate left here is caught by the process probe.
  const liveDaemonVersion = record.active
    ? provenLiveDaemonVersion(await probeConidiadSlotReadiness(slot, record.active))
    : null
  if (liveDaemonVersion === undefined) {
    return false
  }
  if (conidiadGcPinnedDirNames(record, liveDaemonVersion).includes(dirName)) {
    return false
  }
  const transaction = await readConidiadGcTransactionPins(slot, { callerHoldsFence: true })
  return transaction.state === 'pinned' && !transaction.dirNames.includes(dirName)
}
