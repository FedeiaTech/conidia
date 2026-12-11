/** Only positive host evidence proves slot exit. Unanswered probes stay unverifiable and never authorize starting a second slot. */
import type { ServeReadiness } from '../../server/serve-readiness'
import type { ConidiadActivationExpectation } from './conidiad-activation-gate'
import { CONIDIAD_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import { readRemoteConidiadBuildHash } from '../install/conidiad-remote-build-hash'
import {
  launchConidiadSlotAndAwaitReadiness,
  ConidiadActiveReadinessError,
  ConidiadLaunchReadinessError,
  probeActiveConidiadReadiness
} from './conidiad-active-readiness'
import {
  conidiadLivenessProbeCommand,
  conidiadLivenessProvenExited,
  parseConidiadLiveness,
  type ConidiadLiveness
} from '../install/conidiad-remote-launch'
import {
  parseConidiadStopOutcome,
  stopConidiadCommand,
  type ConidiadStopOutcome
} from '../install/conidiad-remote-process-control'
import {
  execConidiadRemote,
  type ConidiadRemoteExecTarget
} from '../install/conidiad-remote-runtime-control'
import { conidiadActivationTransactionRoot } from './conidiad-activation-transaction'
import { heldDataRootPidFromConidiadLog } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-startup-failure'
import {
  initialConidiadActivationAdmissionCommand,
  parseInitialConidiadActivationAdmission,
  type ConidiadInitialActivationAdmission
} from './conidiad-initial-activation-admission'

export const CONIDIAD_SLOT_STOP_WAIT_SECONDS = 20

export type ConidiadSlotOptions = ConidiadRemoteExecTarget & {
  remoteHome: string
  /** Host Node for legacy slots only; a slot's own runtime marker wins. */
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  readinessTimeoutMs?: number
  sleep?: (ms: number) => Promise<void>
}

export type ConidiadSlotIdentity = { version: string; remoteDir: string; buildHash: string }

function expectation(identity: ConidiadSlotIdentity): ConidiadActivationExpectation {
  return { buildHash: identity.buildHash, fullVersion: identity.version }
}

export function conidiadSlotDir(options: ConidiadSlotOptions, version: string): string {
  return computeRemoteInstallDir(CONIDIAD_INSTALL_MODEL, options.remoteHome, version)
}

/** Hash installed bytes so readiness must prove the same build. */
export async function resolveConidiadSlotIdentity(
  options: ConidiadSlotOptions,
  version: string
): Promise<ConidiadSlotIdentity> {
  const remoteDir = conidiadSlotDir(options, version)
  return { version, remoteDir, buildHash: await readRemoteConidiadBuildHash(options, remoteDir) }
}

export function launchConidiadSlot(
  options: ConidiadSlotOptions,
  identity: ConidiadSlotIdentity
): Promise<ServeReadiness> {
  return launchConidiadSlotAndAwaitReadiness(
    options,
    {
      remoteInstallDir: identity.remoteDir,
      nodePath: options.nodePath,
      fullVersion: identity.version,
      userDataDir: options.userDataDir,
      bindHost: options.bindHost,
      port: options.port,
      // Every SSH launch is client-managed, so every one may idle out and be woken on connect.
      activationRoot: conidiadActivationTransactionRoot(options.host, options.remoteHome)
    },
    expectation(identity)
  )
}

/** Proves the slot serves, starting it only on proven exit. */
export async function ensureConidiadSlotServing(
  options: ConidiadSlotOptions,
  identity: ConidiadSlotIdentity
): Promise<ServeReadiness> {
  const liveness = parseConidiadLiveness(
    await execConidiadRemote(options, conidiadLivenessProbeCommand(options.host, identity.remoteDir))
  )
  if (liveness === 'LIVE') {
    return probeActiveConidiadReadiness(
      { ...options, remoteInstallDir: identity.remoteDir },
      expectation(identity)
    )
  }
  if (!conidiadLivenessProvenExited(liveness)) {
    throw new ConidiadActiveReadinessError(
      'unverifiable',
      `conidiad ${identity.version} process state is unverifiable.`
    )
  }
  try {
    return await launchConidiadSlot(options, identity)
  } catch (error) {
    throw await withHeldDataRootCode(options, identity, error)
  }
}

/** conidiad refused the data root to a live owner that still holds it, so retrying cannot succeed. Usually one this app didn't start; an orphan of ours is stopped the same way. */
async function withHeldDataRootCode(
  options: ConidiadSlotOptions,
  identity: ConidiadSlotIdentity,
  error: unknown
): Promise<unknown> {
  if (!(error instanceof ConidiadLaunchReadinessError)) {
    return error
  }
  const pid = heldDataRootPidFromConidiadLog(error.message)
  if (!pid) {
    return error
  }
  try {
    // conidiad.log is append-only, so the refusal may predate this launch; the owner it named must still be live.
    const admission = await dataRootOwnerAdmission(options, identity.remoteDir)
    if (admission.decision !== 'defer' || admission.livePid !== pid) {
      return error
    }
    return new ConidiadLaunchReadinessError(error.verdict, error.message, admission.code)
  } catch {
    return error
  }
}

/** `justLaunched` only for a slot this run started; otherwise the readiness PID must agree. */
export async function stopConidiadSlot(
  options: ConidiadSlotOptions,
  remoteDir: string,
  justLaunched: boolean
): Promise<ConidiadStopOutcome> {
  return parseConidiadStopOutcome(
    await execConidiadRemote(
      options,
      stopConidiadCommand(
        options.host,
        remoteDir,
        justLaunched
          ? { waitSeconds: CONIDIAD_SLOT_STOP_WAIT_SECONDS, justLaunched: true }
          : { waitSeconds: CONIDIAD_SLOT_STOP_WAIT_SECONDS, nodePath: options.nodePath }
      )
    )
  )
}

type ConidiadSlotQuiescence = 'exited' | 'other-slot-serving'

/** Prove candidate exit before replacing state and rule out another running slot, unless it already serves. Missing PID files prove nothing: SSH may drop after nohup but before $! is recorded, so inspect data-root ownership. */
export async function quiesceInterruptedConidiadSlot(
  options: ConidiadSlotOptions,
  /** `null` when nothing was launched, so only `otherSlot` needs ruling out. */
  version: string | null,
  otherSlot: ConidiadSlotIdentity | null
): Promise<ConidiadSlotQuiescence> {
  const remoteDir = version === null ? null : conidiadSlotDir(options, version)
  const stopped =
    remoteDir === null ? 'already-exited' : await stopConidiadSlot(options, remoteDir, false)
  let exited = stopped === 'stopped' || stopped === 'already-exited'
  if ((stopped === 'unknown' || stopped === 'unconfirmed') && remoteDir !== null) {
    // No verified answer, e.g. the slot died before readiness; liveness decides.
    exited = conidiadLivenessProvenExited(await slotLiveness(options, remoteDir))
  }
  if (otherSlot) {
    const other = await slotLiveness(options, otherSlot.remoteDir)
    if (other === 'LIVE' && (exited || stopped === 'no-pid')) {
      // The serving slot holds the instance lock, so a PID-less launch cannot own the state.
      await probeActiveConidiadReadiness(
        { ...options, remoteInstallDir: otherSlot.remoteDir },
        expectation(otherSlot)
      )
      return 'other-slot-serving'
    }
    if (!conidiadLivenessProvenExited(other)) {
      throw new ConidiadActiveReadinessError(
        'unverifiable',
        `conidiad ${version ?? 'candidate'} (${stopped}) and ${otherSlot.version} (${other}) cannot both be ` +
          'ruled out as owners of the shared state; it was not replaced.'
      )
    }
  }
  if (!exited && stopped === 'no-pid' && remoteDir !== null) {
    exited = (await dataRootOwnerAdmission(options, remoteDir)).decision === 'proceed'
  }
  if (!exited) {
    throw new ConidiadActiveReadinessError(
      'unverifiable',
      `conidiad ${version ?? 'candidate'} could not be confirmed stopped (${stopped}); replacing its state would be unsafe.`
    )
  }
  return 'exited'
}

export async function dataRootOwnerAdmission(
  options: ConidiadSlotOptions,
  remoteDir: string
): Promise<ConidiadInitialActivationAdmission> {
  return parseInitialConidiadActivationAdmission(
    await execConidiadRemote(
      options,
      initialConidiadActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        remoteDir,
        options.nodePath
      )
    )
  )
}

export async function slotLiveness(
  options: ConidiadSlotOptions,
  remoteDir: string
): Promise<ConidiadLiveness> {
  return parseConidiadLiveness(
    await execConidiadRemote(options, conidiadLivenessProbeCommand(options.host, remoteDir))
  )
}
