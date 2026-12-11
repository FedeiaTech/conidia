import {
  compareAppVersions,
  isValidAppVersion
} from '../../../shared/app-lifecycle/identity/app-version'
import type { ConidiadManagedPastLiveTerminals } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'
import type { ConidiadUpdateForce } from '../activation/conidiad-update-plan'
import {
  refuseConidiadHostDowngrade,
  type ConidiadHostVersionRefusal
} from '../activation/conidiad-host-version-admission'

export type ManagedConidiadAutoUpdateSkip =
  | 'current'
  | 'no-template'
  | 'rolled-back'
  | 'failed-before'
  | 'migrating'
  | ConidiadHostVersionRefusal

/** Connect honors all skips; Update retries local failures/rollbacks; Force also lifts version skips. */
export type ConidiadUpdateIntent = 'connect' | 'update' | 'force'

export type ManagedConidiadAutoUpdatePlan =
  | { action: 'update' }
  | { action: 'skip'; reason: ManagedConidiadAutoUpdateSkip }

export function planManagedConidiadAutoUpdate(input: {
  record: ConidiadActivationRecord
  candidateVersion: string | null
  appVersion: string
  failedBefore: boolean
}): ManagedConidiadAutoUpdatePlan {
  const { record, candidateVersion } = input
  if (!candidateVersion) {
    return { action: 'skip', reason: 'no-template' }
  }
  if (record.active === candidateVersion) {
    return { action: 'skip', reason: 'current' }
  }
  if (record.rolledBackFrom === candidateVersion) {
    return { action: 'skip', reason: 'rolled-back' }
  }
  const refusal = refuseConidiadHostDowngrade(record, candidateVersion, input.appVersion)
  if (refusal) {
    return { action: 'skip', reason: refusal }
  }
  // A stopped host has no serving fallback; retry even after a prior failed attempt.
  if (record.active === null && record.previous !== null) {
    return { action: 'update' }
  }
  return input.failedBefore ? { action: 'skip', reason: 'failed-before' } : { action: 'update' }
}

export function planConidiadUpdateForIntent(
  intent: ConidiadUpdateIntent,
  input: Parameters<typeof planManagedConidiadAutoUpdate>[0]
): ManagedConidiadAutoUpdatePlan {
  if (intent === 'force') {
    return { action: 'update' }
  }
  if (intent === 'connect') {
    return planManagedConidiadAutoUpdate(input)
  }
  const { rolledBackFrom: _retried, ...record } = input.record
  return planManagedConidiadAutoUpdate({ ...input, record, failedBefore: false })
}

/** Full force over an uncounted census ends terminals conidiad runs itself, so it needs a confirmation, never a bare force. */
export function managedConidiadUpdateForce(input: {
  force?: boolean
  pastLiveTerminals?: ConidiadManagedPastLiveTerminals
  /** The caller confirmed terminals conidiad runs itself end, as CLI `--force --yes` does. */
  endInProcessTerminals?: boolean
}): ConidiadUpdateForce | undefined {
  if (input.pastLiveTerminals) {
    return input.pastLiveTerminals.uncounted ? true : 'live-terminals'
  }
  if (!input.force) {
    return input.force
  }
  return input.endInProcessTerminals === true ? true : 'live-terminals'
}

export function admitConidiadRecordForIntent(
  intent: ConidiadUpdateIntent,
  appVersion: string
): (record: ConidiadActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    conidiadUpdateSkipRefusal(
      planConidiadUpdateForIntent(intent, {
        record,
        candidateVersion,
        appVersion,
        failedBefore: false
      }),
      record,
      candidateVersion,
      appVersion
    )
}

export function conidiadUpdateSkipRefusal(
  plan: ManagedConidiadAutoUpdatePlan,
  record: ConidiadActivationRecord,
  candidateVersion: string,
  appVersion: string
): string | null {
  if (plan.action !== 'skip' || plan.reason === 'current') {
    return null
  }
  return plan.reason === 'rolled-back'
    ? `This host's server rolled back from ${candidateVersion}, so a connect does not activate ` +
        'it again; choose Update or Force to retry it.'
    : `Conidia ${record.activeAppVersion} last ran this host's server, newer than this ` +
        `Conidia (${appVersion}). Update Conidia to start it.`
}

/** Content hashes cannot order updates: compare Conidia versions, or for legacy hosts offer only this desktop's previously deferred build. */
export function availableManagedConidiadUpdate(input: {
  record: ConidiadActivationRecord
  candidateVersion: string | null
  appVersion: string
  /** The build this desktop's last Update or connect deferred on this host. */
  deferredCandidateVersion: string | null
}): string | null {
  const { record, candidateVersion, appVersion } = input
  const hostAppVersion = record.activeAppVersion
  if (!candidateVersion || record.active === null || !isValidAppVersion(appVersion)) {
    return null
  }
  const ordered = hostAppVersion
    ? isValidAppVersion(hostAppVersion) && compareAppVersions(appVersion, hostAppVersion) >= 0
    : input.deferredCandidateVersion === candidateVersion
  if (!ordered) {
    return null
  }
  // Connect rules: a build the user rolled back from is not advertised again.
  const plan = planManagedConidiadAutoUpdate({
    record,
    candidateVersion,
    appVersion,
    failedBefore: false
  })
  return plan.action === 'update' ? candidateVersion : null
}

/** Update anyway was confirmed over one incumbent build; a build activated since then voids it. */
export function admitConfirmedIncumbent(
  admit: (record: ConidiadActivationRecord, candidateVersion: string) => string | null,
  incumbentVersion: string | null
): (record: ConidiadActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    record.active !== incumbentVersion
      ? "This host's server changed since the update was confirmed. Review it and update again."
      : admit(record, candidateVersion)
}
