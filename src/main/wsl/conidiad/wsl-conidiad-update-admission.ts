/** Reuse SSH update admission: keep newer, rolled-back or launch-rejected incumbents serving; fenced activation replans before committing. */
import {
  CONIDIAD_HOST_NEWER_DEFERRAL_CODE,
  CONIDIAD_UPDATE_WSL_MOVE_RUNNING_CODE,
  type WslHostDeferredUpdate
} from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import { refuseConidiadHostDowngrade } from '../../managed-server/activation/conidiad-host-version-admission'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { ConidiadActivationRecord } from '../../managed-server/activation/conidiad-activation-record'
import { readConidiadActivationRecord } from '../../managed-server/activation/conidiad-activation-record-store'
import { readConidiadActivationTransaction } from '../../managed-server/activation/conidiad-activation-transaction-store'
import { isWaitingConidiadUpdateDeferral } from '../../managed-server/lifecycle/conidiad-managed-auto-update'
import {
  conidiadUpdateSkipRefusal,
  planConidiadUpdateForIntent,
  type ManagedConidiadAutoUpdatePlan,
  type ConidiadUpdateIntent
} from '../../managed-server/lifecycle/conidiad-managed-update-decision'
import {
  conidiadUpdateFailureThisLaunch,
  recordConidiadUpdateFailedThisLaunch,
  type ConidiadUpdateFailure,
  type ConidiadUpdateFailureHost
} from '../../managed-server/lifecycle/conidiad-managed-update-failure-memory'
import { CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE } from '../../managed-server/activation/conidiad-installed-activation'
import type { ConidiadSlotOptions } from '../../managed-server/activation/conidiad-recovery-slot'
import { adoptRunningConidiadVersion } from '../../managed-server/activation/conidiad-running-version-adoption'
import type { WslConidiadLaunch } from './wsl-conidiad-launch-contract'

type WslConidiadReadyLaunch = Extract<WslConidiadLaunch, { outcome: 'ready' }>

export type WslConidiadUpdateAdmission =
  | {
      action: 'serve'
      version: string
      readiness: ServeReadiness
      deferredUpdate: WslHostDeferredUpdate | null
    }
  /** Another run holds the host fence; a later connect adopts or deploys. */
  | { action: 'defer'; deferredUpdate: WslHostDeferredUpdate }
  /** Deploy this app's build on this record. */
  | { action: 'deploy'; record: ConidiadActivationRecord }

export async function admitWslConidiadUpdate(args: {
  slot: ConidiadSlotOptions
  record: ConidiadActivationRecord
  candidateVersion: string
  appVersion: string
  host: ConidiadUpdateFailureHost
  intent: ConidiadUpdateIntent
  /** A project move to this distro runs here: a redeploy would cut it off, even when forced. */
  moveRunning?: boolean
}): Promise<WslConidiadUpdateAdmission> {
  const { record, candidateVersion, appVersion } = args
  if (!record.active) {
    return { action: 'deploy', record }
  }
  const failure = conidiadUpdateFailureThisLaunch(args.host)
  const plan = planConidiadUpdateForIntent(args.intent, {
    record,
    candidateVersion,
    appVersion,
    failedBefore: failure !== null
  })
  const heldForMove = args.moveRunning === true && plan.action === 'update'
  if (!heldForMove && (plan.action !== 'skip' || plan.reason === 'current')) {
    return { action: 'deploy', record }
  }
  const adopted = await adoptRunningConidiadVersion(args.slot, record, candidateVersion)
  if (!adopted) {
    // Nothing active any more: deploy on the record the wake read; its fenced admission re-plans.
    return { action: 'deploy', record: await readConidiadActivationRecord(args.slot) }
  }
  if ('outcome' in adopted) {
    const { candidateVersion: version, code, reason, forceable } = adopted
    return {
      action: 'defer',
      deferredUpdate: { candidateVersion: version, code, reason, forceable: forceable === true }
    }
  }
  return {
    action: 'serve',
    version: adopted.version,
    readiness: adopted.readiness,
    deferredUpdate:
      adopted.version === candidateVersion
        ? null
        : heldForMove
          ? {
              candidateVersion,
              code: CONIDIAD_UPDATE_WSL_MOVE_RUNNING_CODE,
              reason:
                'A project is moving to this WSL host; its server updates once the move finishes.',
              forceable: false
            }
          : skippedUpdateHint(plan, failure, record, candidateVersion, appVersion)
  }
}

/** The launch an admission ends in, or the record to deploy on. */
export async function admitWslConidiadLaunch(
  args: Parameters<typeof admitWslConidiadUpdate>[0],
  distro: string,
  readyLaunch: (serving: {
    fullVersion: string
    readiness: ServeReadiness
  }) => Promise<WslConidiadReadyLaunch>
): Promise<WslConidiadLaunch | ConidiadActivationRecord> {
  const admission = await admitWslConidiadUpdate(args)
  if (admission.action === 'deploy') {
    return admission.record
  }
  if (admission.action === 'defer') {
    return { outcome: 'deferred', distro, ...admission.deferredUpdate }
  }
  const ready = await readyLaunch({
    fullVersion: admission.version,
    readiness: admission.readiness
  })
  return admission.deferredUpdate ? { ...ready, deferredUpdate: admission.deferredUpdate } : ready
}

/** Offer Update/Force for retriable host deferrals; newer hosts get no hint because Update cannot change that refusal. */
function skippedUpdateHint(
  plan: ManagedConidiadAutoUpdatePlan,
  failure: ConidiadUpdateFailure | null,
  record: ConidiadActivationRecord,
  candidateVersion: string,
  appVersion: string
): WslHostDeferredUpdate | null {
  if (plan.action !== 'skip') {
    return null
  }
  if (plan.reason === 'failed-before' && failure) {
    return { candidateVersion, ...failure, forceable: true }
  }
  const refusal =
    plan.reason === 'rolled-back'
      ? conidiadUpdateSkipRefusal(plan, record, candidateVersion, appVersion)
      : null
  return refusal
    ? {
        candidateVersion,
        code: CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE,
        reason: refusal,
        forceable: true
      }
    : null
}

/** Do not retry rejected/thrown incumbent updates this launch, matching SSH. Waits/policy refusals never attempted activation and record no failure. */
export function recordWslConidiadUpdateFailure(
  host: ConidiadUpdateFailureHost,
  incumbentVersion: string | null,
  failure: ConidiadUpdateFailure | null
): void {
  if (incumbentVersion && failure) {
    recordConidiadUpdateFailedThisLaunch(host, failure)
  }
}

export function wslConidiadDeferralFailure(deployed: {
  code: string
  reason: string
}): ConidiadUpdateFailure | null {
  return isWaitingConidiadUpdateDeferral(deployed.code) ||
    deployed.code === CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE
    ? null
    : { code: deployed.code, reason: deployed.reason }
}

/** A policy refusal over a host a newer Conidia runs gets its own code: an Update cannot pass it. */
export async function wslConidiadDeferralCode(
  slot: ConidiadSlotOptions,
  deployed: { code: string; fullVersion: string },
  appVersion: string
): Promise<string> {
  if (deployed.code !== CONIDIAD_ACTIVATION_POLICY_REFUSED_CODE) {
    return deployed.code
  }
  const record = await readConidiadActivationRecord(slot).catch(() => null)
  return record && refuseConidiadHostDowngrade(record, deployed.fullVersion, appVersion)
    ? CONIDIAD_HOST_NEWER_DEFERRAL_CODE
    : deployed.code
}

/** The record only once the incumbent is back and no journal awaits recovery; else null. */
export async function readRestoredWslConidiadRecord(
  slot: ConidiadSlotOptions,
  incumbent: string
): Promise<ConidiadActivationRecord | null> {
  // Unreadable transaction state proves no restoration; preserve the rejection.
  if (await readConidiadActivationTransaction(slot).catch(() => true)) {
    return null
  }
  const record = await readConidiadActivationRecord(slot).catch(() => null)
  return record?.active === incumbent ? record : null
}
