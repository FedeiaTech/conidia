import type { ConidiadManagedDeferral } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'

type RecordedDeferral = ConidiadManagedDeferral & { deferredAt: string }

/** Which activation a host is on: a version alone repeats when a host moves away and back. */
export type ConidiadIncumbent = Pick<ConidiadActivationRecord, 'active' | 'activatedAt'>

type StoredDeferral = RecordedDeferral & {
  /** The host's activation when the deferral was recorded. */
  incumbentAtDeferral: ConidiadIncumbent
}

const deferrals = new Map<string, StoredDeferral>()

export function recordManagedConidiadUpdateDeferral(
  environmentId: string,
  deferral: ConidiadManagedDeferral,
  incumbent: ConidiadIncumbent,
  now = new Date()
): void {
  deferrals.set(environmentId, {
    ...deferral,
    deferredAt: now.toISOString(),
    incumbentAtDeferral: { active: incumbent.active, activatedAt: incumbent.activatedAt }
  })
}

export function clearManagedConidiadUpdateDeferral(environmentId: string): void {
  deferrals.delete(environmentId)
}

/** Forget a deferral once the host's activation moves, since it described a host state that is gone
 *  (builds of one release differ only by an unorderable content hash), or once its candidate
 *  is the build the host runs, since nothing is left to update. */
export function currentManagedConidiadUpdateDeferral(
  environmentId: string,
  incumbent: ConidiadIncumbent
): RecordedDeferral | null {
  const stored = deferrals.get(environmentId)
  if (!stored) {
    return null
  }
  const { incumbentAtDeferral, ...deferral } = stored
  if (
    incumbent.active === deferral.candidateVersion ||
    incumbentAtDeferral.active !== incumbent.active ||
    incumbentAtDeferral.activatedAt !== incumbent.activatedAt
  ) {
    clearManagedConidiadUpdateDeferral(environmentId)
    return null
  }
  return deferral
}
