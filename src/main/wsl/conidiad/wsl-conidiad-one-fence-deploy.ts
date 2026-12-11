/**
 * A same-version WSL connect takes one activation fence instead of two: the deploy confirms the
 * slot is installed and skips its own fence, then the wake's fence re-reads the record and starts
 * the slot if it stopped. A fence the snapshot saw held, another version active by then, or a busy
 * fence all run the full deploy and wake, as before.
 */
import type { ConidiadActivationRecord } from '../../managed-server/activation/conidiad-activation-record'
import { wakeExpectedConidiadUnderOneFence } from '../../managed-server/lifecycle/conidiad-managed-wake'
import type {
  ConidiadDeployOptions,
  ConidiadDeployResult
} from '../../managed-server/install/conidiad-remote-deploy'
import type { ConidiadSlotOptions } from '../../managed-server/activation/conidiad-recovery-slot'

type DeployExtra = Pick<ConidiadDeployOptions, 'preRead' | 'sameVersionFencedByCaller'>

export async function deployWslConidiadWithOneFence(
  slot: ConidiadSlotOptions,
  deploy: (extra: DeployExtra) => Promise<ConidiadDeployResult>,
  hinted: { preRead?: { record: ConidiadActivationRecord; fenceOpen: boolean } }
): Promise<{ deployed: ConidiadDeployResult; woken: boolean }> {
  if (!hinted.preRead?.fenceOpen) {
    return { deployed: await deploy(hinted), woken: false }
  }
  const first = await deploy({ ...hinted, sameVersionFencedByCaller: true })
  if (first.outcome !== 'already-active') {
    return { deployed: first, woken: false }
  }
  const wake = await wakeExpectedConidiadUnderOneFence(slot, first.fullVersion)
  if (wake.outcome === 'replan' || wake.outcome === 'fenced') {
    // The host moved since the snapshot, so this deploy takes no hints.
    return { deployed: await deploy({}), woken: false }
  }
  if (wake.outcome === 'recovery-refused') {
    throw new Error(wake.reason)
  }
  return { deployed: first, woken: true }
}
