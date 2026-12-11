// Win32-OpenSSH kills session jobs; require native breakaway without WMI/PowerShell, then record PID plus creation time.
import {
  CONIDIAD_WINDOWS_BREAKAWAY_CONTRACT,
  parseWindowsBreakawayLaunchReport,
  WINDOWS_BREAKAWAY_ENV_FLAG,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG,
  WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
  WINDOWS_BREAKAWAY_STDERR_FLAG,
  WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
  WINDOWS_BREAKAWAY_STDOUT_FLAG
} from '../../../shared/remote-runtime/conidiad-lifecycle/windows-breakaway-launch'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  conidiadWindowsNodeCommandLine,
  conidiadWindowsSlotOpCommand,
  readConidiadWindowsEncodedAnswer
} from './conidiad-remote-windows-node'
import {
  CONIDIAD_WINDOWS_ENTRY_MARKER,
  CONIDIAD_WINDOWS_RUNTIME_MARKER
} from '../host-state/conidiad-windows-host-script'
import {
  CONIDIAD_LOG_FILENAME,
  CONIDIAD_READINESS_FILENAME,
  CONIDIAD_WINDOWS_PROCESS_FILENAME
} from './conidiad-remote-host-support'
import { conidiadManagedLaunchEnv, type ConidiadLaunchSpec } from './conidiad-remote-launch'
import { CONIDIAD_WINDOWS_LAUNCH_REFUSED_CODE } from '../../conidiad/diagnostics/conidiad-host-unavailable'

export class ConidiadWindowsLaunchRefusedError extends Error {
  readonly code = CONIDIAD_WINDOWS_LAUNCH_REFUSED_CODE
  constructor(reason: string) {
    super(
      `The Windows host refused to start conidiad outside the SSH session (${reason}). conidiad needs ` +
        'a job that allows breakaway and a slot with the process-tree launcher; it never falls ' +
        'back to WMI.'
    )
    this.name = 'ConidiadWindowsLaunchRefusedError'
  }
}

/** The launcher reported that it could not start conidiad. */
export class ConidiadWindowsLaunchFailedError extends Error {
  constructor(detail: string) {
    super(`conidiad's Windows launcher did not start the candidate: ${detail}.`)
    this.name = 'ConidiadWindowsLaunchFailedError'
  }
}

/** Resolve pinned slot runtime and remove stale instance-stop intent before launch. */
export function windowsConidiadLaunchRuntimeCommand(
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return conidiadWindowsSlotOpCommand(host, slotDir, 'slot-runtime', [slotDir, 'clear-stop-request'])
}

export function readWindowsConidiadSlotRuntime(output: string): string {
  const runtime = readConidiadWindowsEncodedAnswer(output, CONIDIAD_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this conidiad slot needs.')
  }
  return runtime
}

/** Older host scripts omit entry, implying the legacy single-file launcher. */
export function readWindowsConidiadSlotEntry(
  output: string,
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return (
    readConidiadWindowsEncodedAnswer(output, CONIDIAD_WINDOWS_ENTRY_MARKER) ??
    joinRemotePath(host, slotDir, 'conidiad.js')
  )
}

export function windowsConidiadLaunchCommand(
  host: RemoteHostPlatform,
  spec: ConidiadLaunchSpec,
  slotRuntime: string,
  slotEntry = joinRemotePath(host, spec.remoteInstallDir, 'conidiad.js')
): string {
  const dir = spec.remoteInstallDir
  return conidiadWindowsNodeCommandLine(slotRuntime, [
    ...(slotEntry ? [slotEntry] : []),
    WINDOWS_BREAKAWAY_LAUNCH_FLAG,
    // CREATE_ALWAYS removes stale readiness before the launcher returns.
    WINDOWS_BREAKAWAY_STDOUT_FLAG,
    joinRemotePath(host, dir, CONIDIAD_READINESS_FILENAME),
    WINDOWS_BREAKAWAY_STDERR_FLAG,
    joinRemotePath(host, dir, CONIDIAD_LOG_FILENAME),
    // Preserve previous stderr for crash diagnosis across restart.
    WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
    WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
    joinRemotePath(host, dir, CONIDIAD_WINDOWS_PROCESS_FILENAME),
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `CONIDIA_VERSION=${spec.fullVersion}`,
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `CONIDIA_USER_DATA=${spec.userDataDir}`,
    ...conidiadManagedLaunchEnv(spec).flatMap(([name, value]) => [
      WINDOWS_BREAKAWAY_ENV_FLAG,
      `${name}=${value}`
    ]),
    CONIDIAD_WINDOWS_BREAKAWAY_CONTRACT.argsFlag,
    '--json',
    '--bind',
    spec.bindHost,
    '--port',
    String(spec.port)
  ])
}

export function hasWindowsConidiadLaunchReport(output: string): boolean {
  return parseWindowsBreakawayLaunchReport(CONIDIAD_WINDOWS_BREAKAWAY_CONTRACT, output) !== null
}

/** Return launched PID or surface native-breakaway refusal/failure. */
export function readWindowsConidiadLaunchReport(output: string): number {
  const report = parseWindowsBreakawayLaunchReport(CONIDIAD_WINDOWS_BREAKAWAY_CONTRACT, output)
  if (report?.method === 'breakaway') {
    return report.pid
  }
  if (report?.method === 'unavailable') {
    throw new ConidiadWindowsLaunchRefusedError(
      report.step ? `${report.reason} at ${report.step}` : report.reason
    )
  }
  if (report?.method === 'failed') {
    throw new ConidiadWindowsLaunchFailedError(
      `${report.reason}${report.step ? ` at ${report.step}` : ''} (code ${String(report.code ?? 0)})`
    )
  }
  throw new Error("conidiad's Windows launcher did not start the candidate: no launch report.")
}
