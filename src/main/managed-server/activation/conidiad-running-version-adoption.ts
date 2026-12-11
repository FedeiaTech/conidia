/** Pair with an already-running foreign build before considering update; an unpaired first deploy cannot census its terminals. */
import type { ServeReadiness } from '../../server/serve-readiness'
import type { ConidiadManagedDeferral } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { conidiadActivationFenceRefusal } from './conidiad-activation-fence-hold'
import {
  ConidiadActiveReadinessError,
  probeActiveConidiadReadiness
} from './conidiad-active-readiness'
import type { ConidiadActivationRecord } from './conidiad-activation-record'
import { readConidiadActivationRecord } from './conidiad-activation-record-store'
import { wakeStoppedManagedConidiad } from '../lifecycle/conidiad-managed-wake'
import { resolveConidiadSlotIdentity, type ConidiadSlotOptions } from './conidiad-recovery-slot'

export type ConidiadRunningAdoption = {
  version: string
  readiness: ServeReadiness
  /** Reads the adopted slot's readiness again, e.g. after it rebinds its port. */
  reprobe: () => Promise<ServeReadiness>
}

/** No foreign activation returns null for normal deploy. A held peer fence defers: deploying without pairing would only fail census. */
export async function adoptRunningConidiadVersion(
  slot: ConidiadSlotOptions,
  record: ConidiadActivationRecord,
  localVersion: string,
  retryClearedFence = true
): Promise<ConidiadRunningAdoption | ConidiadManagedDeferral | null> {
  if (!record.active || record.active === localVersion) {
    return null
  }
  // Wake only on proven server exit; idle stops leave daemon terminals alive.
  const wake = await wakeStoppedManagedConidiad(slot)
  switch (wake.outcome) {
    // Another desktop stopped it meanwhile; the deploy's own gates decide.
    case 'not-activated':
      return null
    case 'fenced': {
      // E.g. another desktop starting it after a reboot; a later connect pairs with it.
      const { cleared, ...refusal } = await conidiadActivationFenceRefusal(slot, 'server start')
      if (cleared && retryClearedFence) {
        return adoptRunningConidiadVersion(slot, record, localVersion, false)
      }
      return { outcome: 'deferred', candidateVersion: localVersion, ...refusal, forceable: false }
    }
    case 'unverifiable':
      throw new ConidiadActiveReadinessError(
        'unverifiable',
        `Conidia ${record.active} runs this host's server, but its process state is unverifiable, ` +
          'so it was left as it is. Try connecting again.'
      )
    case 'recovery-refused':
      throw new Error(wake.reason)
    case 'serving':
    case 'started':
      break
  }
  // Re-read activation because wake follows peer changes to the current record.
  const active = (await readConidiadActivationRecord(slot)).active
  if (!active || active === localVersion) {
    return null
  }
  const identity = await resolveConidiadSlotIdentity(slot, active)
  const reprobe = () =>
    probeActiveConidiadReadiness(
      { ...slot, remoteInstallDir: identity.remoteDir },
      { buildHash: identity.buildHash, fullVersion: identity.version }
    )
  return { version: active, readiness: await reprobe(), reprobe }
}
