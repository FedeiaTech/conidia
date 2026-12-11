import { writeConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import type { ConidiadActivationRecoveryResult } from '../activation/conidiad-activation-recovery'
import type { ConidiadDecommissionRecoveryPlan } from './conidiad-decommission-transaction'
import { recoverFencedConidiadStop, settleConidiadDecommissionStop } from './conidiad-decommission-stop'
import {
  conidiadLivenessProbeCommand,
  conidiadLivenessProvenExited,
  parseConidiadLiveness
} from '../install/conidiad-remote-launch'
import { execConidiadRemote } from '../install/conidiad-remote-runtime-control'
import {
  ensureConidiadSlotServing,
  conidiadSlotDir,
  resolveConidiadSlotIdentity,
  type ConidiadSlotOptions
} from '../activation/conidiad-recovery-slot'

/** Only proven exit clears an interrupted decommission journal. */
export async function reconcileConidiadDecommission(
  options: ConidiadSlotOptions,
  plan: ConidiadDecommissionRecoveryPlan
): Promise<ConidiadActivationRecoveryResult> {
  if (plan.action === 'keep-serving') {
    const identity = await resolveConidiadSlotIdentity(options, plan.version)
    return {
      outcome: 'recovered',
      resolution: 'restored-incumbent',
      activeVersion: plan.version,
      readiness: await ensureConidiadSlotServing(options, identity)
    }
  }
  if (plan.action === 'resume-stop') {
    const settlement = await (plan.request.schemaVersion === 2
      ? recoverFencedConidiadStop(options, plan.request)
      : settleConidiadDecommissionStop(options, plan.request))
    if (settlement.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: settlement.verdict,
        code: 'conidiad_recovery_decommission_unsettled',
        reason: settlement.reason
      }
    }
    if (settlement.state === 'withdrawn') {
      return reconcileConidiadDecommission(options, {
        action: 'keep-serving',
        version: plan.request.version
      })
    }
    return reconcileConidiadDecommission(options, {
      action: 'confirm-decommissioned',
      version: plan.request.version,
      record: plan.record
    })
  }
  // Live or unanswered slots retain the fence; only proven exit permits commit.
  const liveness = parseConidiadLiveness(
    await execConidiadRemote(
      options,
      conidiadLivenessProbeCommand(options.host, conidiadSlotDir(options, plan.version))
    )
  )
  if (!conidiadLivenessProvenExited(liveness)) {
    return {
      outcome: 'refused',
      verdict: liveness === 'LIVE' ? 'live' : 'unverifiable',
      code: 'conidiad_recovery_decommissioned_slot_not_exited',
      reason: `conidiad ${plan.version} is recorded as stopped but is ${liveness.toLowerCase()}.`
    }
  }
  if (plan.record) {
    await writeConidiadActivationRecord(options, plan.record)
  }
  return { outcome: 'recovered', resolution: 'committed', activeVersion: null, readiness: null }
}
