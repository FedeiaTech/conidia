import { CONIDIAD_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-profile-preflight'
import {
  conidiadLaunchCommand,
  parseConidiadReadinessOutput,
  type ConidiadLaunchSpec,
  type ConidiadReadinessParse
} from './conidiad-remote-launch'
import {
  hasWindowsConidiadLaunchReport,
  readWindowsConidiadLaunchReport,
  readWindowsConidiadSlotRuntime,
  readWindowsConidiadSlotEntry,
  windowsConidiadLaunchCommand,
  windowsConidiadLaunchRuntimeCommand
} from './conidiad-remote-launch-windows'
import {
  CONIDIAD_READINESS_WAIT_MAX_SECONDS,
  conidiadLaunchExitedDuringWait,
  conidiadReadinessWaitCommand,
  parseConidiadReadinessWaitOutput
} from './conidiad-remote-readiness-wait'
import type { ConidiadHostTransport } from './conidiad-host-transport'
import { errorMessage } from '../../../shared/errors/error-message'
import {
  execCommand,
  isSshCommandExitError,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import {
  currentConidiadFence,
  isConidiadFenceLost,
  ConidiadFenceLostError,
  posixConidiadFenceGuard
} from '../activation/conidiad-activation-fence-scope'
import { conidiadWindowsHomeOpCommand } from './conidiad-remote-windows-node'
import { CONIDIAD_WINDOWS_FENCE_ARG } from '../host-state/conidiad-windows-host-fence-ops'
import {
  isWindowsRemoteHost,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

// Pause even after early host answers to avoid a tight retry loop.
const READINESS_RETRY_PAUSE_MS = 1_000

export type ConidiadRemoteExecTarget = {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  /** Locates the runtime store for host-record scripts; required on Windows, unused elsewhere. */
  remoteHome?: string
}

/** A held activation fence must still name this run before any host step. */
export async function execConidiadRemote(
  target: ConidiadRemoteExecTarget,
  command: string,
  signal = target.signal,
  beforeDispatch?: () => void
): Promise<string> {
  const fence = currentConidiadFence()
  const run = (line: string): Promise<string> =>
    execCommand(target.conn, line, {
      wrapCommand: target.host.commandDialect !== 'powershell',
      signal
    })
  try {
    if (!fence) {
      beforeDispatch?.()
      return await run(command)
    }
    if (!isWindowsRemoteHost(target.host)) {
      beforeDispatch?.()
      return await run(`${posixConidiadFenceGuard(fence)} ${command}`)
    }
    // Host ops check ownership internally; other commands need a preceding check.
    if (!command.includes(CONIDIAD_WINDOWS_FENCE_ARG) && target.remoteHome) {
      await run(conidiadWindowsHomeOpCommand(target.host, target.remoteHome, 'fence-check', []))
    }
    beforeDispatch?.()
    return await run(command)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    throw isConidiadFenceLost(error) ? new ConidiadFenceLostError() : error
  }
}

/** Only confirmed failures use fallback; unconfirmed failures and lost fences propagate. */
export function execConidiadRemoteOr(
  target: ConidiadRemoteExecTarget,
  command: string,
  fallback = ''
): Promise<string> {
  return execConidiadRemote(target, command).catch((error: unknown) => {
    if (isUnconfirmedSshCommandTermination(error) || error instanceof ConidiadFenceLostError) {
      throw error
    }
    return fallback
  })
}

/** Recovery paths must finish even when the request that started them was cancelled. */
export function withoutAbortSignal<T extends { signal?: AbortSignal }>(
  options: T
): Omit<T, 'signal'> {
  const { signal: _signal, ...rest } = options
  return rest
}

export async function launchConidiadAndAwaitReadiness(
  target: ConidiadRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
  },
  spec: ConidiadLaunchSpec
): Promise<ConidiadReadinessParse> {
  if (isWindowsRemoteHost(target.host)) {
    const slotAnswer = await execConidiadRemote(
      target,
      windowsConidiadLaunchRuntimeCommand(target.host, spec.remoteInstallDir)
    )
    const slotRuntime = readWindowsConidiadSlotRuntime(slotAnswer)
    const slotEntry = readWindowsConidiadSlotEntry(slotAnswer, target.host, spec.remoteInstallDir)
    readWindowsConidiadLaunchReport(
      await windowsLaunchReportOutput(
        target,
        windowsConidiadLaunchCommand(target.host, spec, slotRuntime, slotEntry)
      )
    )
  } else {
    await execConidiadRemote(
      target,
      conidiadLaunchCommand(
        target.host,
        spec,
        target.conn.conidiadLaunchDetach ?? 'nohup',
        (await target.conn.conidiadLaunchEnv?.({ fullVersion: spec.fullVersion })) ?? []
      )
    )
  }
  const deadline = Date.now() + (target.readinessTimeoutMs ?? CONIDIAD_STARTUP_READINESS_TIMEOUT_MS)
  const sleep = target.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  let last = parseConidiadReadinessOutput('')
  let lastWaitError: unknown
  // Always read once, even if client scheduling outlasted the deadline.
  for (let first = true; first || Date.now() < deadline; first = false) {
    target.signal?.throwIfAborted()
    const waitSeconds = Math.min(
      CONIDIAD_READINESS_WAIT_MAX_SECONDS,
      Math.ceil((deadline - Date.now()) / 1000)
    )
    let output: string
    try {
      output = await execConidiadRemote(
        target,
        conidiadReadinessWaitCommand(target.host, spec.remoteInstallDir, waitSeconds)
      )
    } catch (error) {
      if (
        (error instanceof Error && error.name === 'AbortError') ||
        isUnconfirmedSshCommandTermination(error) ||
        error instanceof ConidiadFenceLostError
      ) {
        throw error
      }
      // Failed reads do not prove launch failure; stopping here could kill a healthy candidate.
      lastWaitError = error
      console.warn(`[conidiad] readiness wait failed; retrying: ${errorMessage(error)}`)
      await sleep(READINESS_RETRY_PAUSE_MS)
      continue
    }
    target.signal?.throwIfAborted()
    lastWaitError = undefined
    last = parseConidiadReadinessWaitOutput(target.host, output)
    // An exited launch answers as the deadline would, so callers attach the same log tail.
    if (last.state !== 'pending' || conidiadLaunchExitedDuringWait(target.host, output)) {
      return last
    }
    await sleep(READINESS_RETRY_PAUSE_MS)
  }
  if (lastWaitError !== undefined) {
    throw lastWaitError
  }
  return last
}

/** The launcher writes its report before exiting nonzero, so a failed launch still names its cause. */
async function windowsLaunchReportOutput(
  target: ConidiadRemoteExecTarget,
  command: string
): Promise<string> {
  try {
    return await execConidiadRemote(target, command)
  } catch (error) {
    // Without a report the command error carries the better diagnostic.
    if (isSshCommandExitError(error) && hasWindowsConidiadLaunchReport(error.stdout)) {
      return error.stdout
    }
    throw error
  }
}
