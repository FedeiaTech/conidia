import { evaluateConidiadActivation, type ConidiadActivationVerdict } from './conidiad-activation-gate'
import { conidiadActivationTransactionRoot } from './conidiad-activation-transaction'
import type { ConidiadReadinessParse } from '../install/conidiad-remote-launch'
import {
  launchConidiadAndAwaitReadiness,
  type ConidiadRemoteExecTarget
} from '../install/conidiad-remote-runtime-control'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'

type CandidateLaunchTarget = Parameters<typeof launchConidiadAndAwaitReadiness>[0] &
  ConidiadRemoteExecTarget & {
    remoteHome: string
    nodePath: string
    userDataDir: string
    bindHost: string
    port: number
  }

/** Rethrow unconfirmed SSH cleanup: it provides no candidate evidence and must never mean rejection. */
export async function launchAndJudgeConidiadSlot(
  options: CandidateLaunchTarget,
  slot: { remoteInstallDir: string; fullVersion: string; buildHash: string }
): Promise<{ verdict: ConidiadActivationVerdict; launchError: unknown }> {
  let parsed: ConidiadReadinessParse | null = null
  let launchError: unknown
  try {
    parsed = await launchConidiadAndAwaitReadiness(options, {
      remoteInstallDir: slot.remoteInstallDir,
      nodePath: options.nodePath,
      fullVersion: slot.fullVersion,
      userDataDir: options.userDataDir,
      bindHost: options.bindHost,
      port: options.port,
      activationRoot: conidiadActivationTransactionRoot(options.host, options.remoteHome)
    })
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    launchError = error
  }
  const verdict = evaluateConidiadActivation(parsed?.state === 'ready' ? parsed.readiness : null, {
    buildHash: slot.buildHash,
    fullVersion: slot.fullVersion
  })
  return { verdict, launchError }
}
