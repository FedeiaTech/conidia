import { evaluateConidiadActivation, type ConidiadActivationExpectation } from './conidiad-activation-gate'
import {
  conidiadLivenessProbeCommand,
  parseConidiadLiveness,
  type ConidiadLaunchSpec,
  type ConidiadReadinessParse
} from '../install/conidiad-remote-launch'
import {
  execConidiadRemote,
  launchConidiadAndAwaitReadiness,
  type ConidiadRemoteExecTarget
} from '../install/conidiad-remote-runtime-control'
import {
  parseConidiadReadinessWaitOutput,
  readConidiadReadinessNowCommand
} from '../install/conidiad-remote-readiness-wait'
import type { ServeReadiness } from '../../server/serve-readiness'
import { withConidiadLogTail } from '../install/conidiad-remote-log-tail'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

type ConidiadReadinessFailureVerdict = 'exited' | 'unverifiable' | 'rejected'

export class ConidiadActiveReadinessError extends Error {
  constructor(
    readonly verdict: ConidiadReadinessFailureVerdict,
    message: string
  ) {
    super(message)
    this.name = 'ConidiadActiveReadinessError'
  }
}

/** A launched conidiad that did not publish acceptable readiness; inspection failures stay the base error. */
export class ConidiadLaunchReadinessError extends ConidiadActiveReadinessError {
  constructor(
    verdict: ConidiadReadinessFailureVerdict,
    message: string,
    /** A setup deferral code, when the host proved why the launch failed. */
    readonly code?: string
  ) {
    super(verdict, message)
    this.name = 'ConidiadLaunchReadinessError'
  }
}

function gatedReadiness(
  parsed: ConidiadReadinessParse,
  expectation: ConidiadActivationExpectation,
  label: string
): ServeReadiness {
  const readiness = parsed.state === 'ready' ? parsed.readiness : null
  const verdict = evaluateConidiadActivation(readiness, expectation)
  if (verdict.decision === 'reject') {
    throw new ConidiadActiveReadinessError(
      'rejected',
      `${label} failed its readiness check: ${verdict.reason}`
    )
  }
  if (!readiness) {
    throw new ConidiadActiveReadinessError(
      'rejected',
      `${label} passed activation without a readiness payload.`
    )
  }
  const coverage = conidiadDaemonCoverageRefusal(readiness)
  if (coverage) {
    throw new ConidiadActiveReadinessError('rejected', `${label} ${coverage}`)
  }
  return readiness
}

/** Require PTY self-test coverage, or handshake on platforms that cannot spawn-probe. Older slots without coverage metadata retain the identity-only gate. */
function conidiadDaemonCoverageRefusal(readiness: ServeReadiness): string | null {
  const health = readiness.health
  const coverage = health?.terminalDaemon?.selfTest?.coverage
  if (!health || coverage === undefined || coverage === 'pty-spawn') {
    return null
  }
  if (coverage === 'handshake' && health.platform === 'win32') {
    return null
  }
  return (
    `reported terminal-daemon coverage '${String(coverage)}', which does not prove a PTY can ` +
    `be created on ${health.platform}.`
  )
}

export async function probeActiveConidiadReadiness(
  target: ConidiadRemoteExecTarget & { remoteInstallDir: string },
  expectation: ConidiadActivationExpectation
): Promise<ServeReadiness> {
  assertActiveConidiadLive(
    await execConidiadRemote(target, conidiadLivenessProbeCommand(target.host, target.remoteInstallDir)),
    expectation
  )
  return activeConidiadReadinessFromOutput(
    target.host,
    await execConidiadRemote(
      target,
      readConidiadReadinessNowCommand(target.host, target.remoteInstallDir)
    ),
    expectation
  )
}

/** Throws unless the liveness probe's answer proves the active slot's process is running. */
export function assertActiveConidiadLive(
  livenessOutput: string,
  expectation: ConidiadActivationExpectation
): void {
  const liveness = parseConidiadLiveness(livenessOutput)
  if (liveness === 'DEAD') {
    throw new ConidiadActiveReadinessError(
      'exited',
      `conidiad ${expectation.fullVersion} is recorded active but its process has exited.`
    )
  }
  if (liveness === 'NEVER_LAUNCHED') {
    throw new ConidiadActiveReadinessError(
      'exited',
      `conidiad ${expectation.fullVersion} is recorded active but was never started from its install directory.`
    )
  }
  if (liveness !== 'LIVE') {
    throw new ConidiadActiveReadinessError(
      'unverifiable',
      `conidiad ${expectation.fullVersion} process state is unverifiable.`
    )
  }
}

export function activeConidiadReadinessFromOutput(
  host: RemoteHostPlatform,
  readinessOutput: string,
  expectation: ConidiadActivationExpectation
): ServeReadiness {
  return gatedReadiness(
    parseConidiadReadinessWaitOutput(host, readinessOutput),
    expectation,
    'The active conidiad'
  )
}

/** Accept recovery/rollback launches only when they prove the expected build. */
export async function launchConidiadSlotAndAwaitReadiness(
  target: ConidiadRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
  },
  spec: ConidiadLaunchSpec,
  expectation: ConidiadActivationExpectation
): Promise<ServeReadiness> {
  const parsed = await launchConidiadAndAwaitReadiness(target, spec)
  try {
    return gatedReadiness(parsed, expectation, `conidiad ${spec.fullVersion}`)
  } catch (error) {
    if (!(error instanceof ConidiadActiveReadinessError)) {
      throw error
    }
    const message = await withConidiadLogTail(target, spec.remoteInstallDir, error.message)
    throw new ConidiadLaunchReadinessError(error.verdict, message)
  }
}
