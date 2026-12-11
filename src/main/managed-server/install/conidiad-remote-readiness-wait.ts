// Wait on-host in one bounded exec; repeated SSH polling spawned process bursts and triggered Windows EDR.
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  CONIDIAD_PID_FILENAME,
  CONIDIAD_PID_MACHINE_FILENAME,
  CONIDIAD_READINESS_FILENAME,
  CONIDIAD_READINESS_MAX_BYTES,
  CONIDIAD_LAUNCH_MACHINE_COMMAND,
  POSIX_NO_SUCH_PROCESS_CASE
} from './conidiad-remote-host-support'
import {
  parseConidiadReadinessOutput,
  readConidiadReadinessCommand,
  type ConidiadReadinessParse
} from './conidiad-remote-launch'
import {
  conidiadWindowsSlotOpCommand,
  readConidiadWindowsEncodedAnswer
} from './conidiad-remote-windows-node'
import { CONIDIAD_WINDOWS_READINESS_MARKER } from '../host-state/conidiad-windows-host-script'

// Stay below the 30-second exec timeout so waits can answer before channel expiry.
export const CONIDIAD_READINESS_WAIT_MAX_SECONDS = 20

const CONIDIAD_LAUNCH_EXITED_MARKER = 'CONIDIAD_LAUNCH_EXITED'

function posixReadinessWaitCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  waitSeconds: number
): string {
  const file = quotePosixShell(joinRemotePath(host, remoteInstallDir, CONIDIAD_READINESS_FILENAME))
  const read = `head -c ${CONIDIAD_READINESS_MAX_BYTES + 1} ${file} 2>/dev/null`
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, CONIDIAD_PID_FILENAME))
  const pidMachine = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, CONIDIAD_PID_MACHINE_FILENAME)
  )
  return [
    // Fail early only on proven exit from the launching machine; shared homes and unverified PIDs must keep waiting.
    `conidiad_launch_here() { conidiad_recorded=$(cat ${pidMachine} 2>/dev/null) && [ -n "$conidiad_recorded" ] && [ "$conidiad_recorded" = "$(${CONIDIAD_LAUNCH_MACHINE_COMMAND} 2>/dev/null)" ]; };`,
    `conidiad_launch_exited() { conidiad_launch_here || return 1; pid=$(cat ${pidFile} 2>/dev/null); case "$pid" in "" | *[!0-9]*) return 1;; esac;`,
    `probe_error=$(LC_ALL=C kill -0 "$pid" 2>&1) || { case "$probe_error" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 0;; esac; return 1; };`,
    'case "$(ps -o stat= -p "$pid" 2>/dev/null)" in Z*) return 0;; esac; return 1; };',
    // Probe fractional sleep once; POSIX hosts may support only integer seconds.
    'if sleep 0.05 2>/dev/null; then conidiad_readiness_wait_step=0.05; conidiad_readiness_full_every=5;',
    'else conidiad_readiness_wait_step=1; conidiad_readiness_full_every=1; fi;',
    // Bound elapsed time, not iterations: slow filesystem reads otherwise overrun the client exec deadline.
    `conidiad_readiness_wait_end=$(($(date +%s) + ${waitSeconds})); conidiad_readiness_polls=0;`,
    // Between full checks (every 0.25 s) only a builtin test watches for the file, so polling spawns nothing.
    `while :; do if [ -s ${file} ] || [ $((conidiad_readiness_polls % conidiad_readiness_full_every)) -eq 0 ]; then`,
    '[ "$(date +%s)" -lt "$conidiad_readiness_wait_end" ] || break;',
    `[ "$(${read} | wc -l)" -gt 0 ] && break;`,
    `[ "$(${read} | wc -c)" -gt ${CONIDIAD_READINESS_MAX_BYTES} ] && break;`,
    `conidiad_launch_exited && { echo ${CONIDIAD_LAUNCH_EXITED_MARKER}; break; };`,
    'fi; conidiad_readiness_polls=$((conidiad_readiness_polls + 1)); sleep "$conidiad_readiness_wait_step"; done;',
    `${read} || true`
  ].join(' ')
}

export function conidiadReadinessWaitCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  waitSeconds: number
): string {
  const seconds = Math.max(0, Math.min(CONIDIAD_READINESS_WAIT_MAX_SECONDS, Math.ceil(waitSeconds)))
  if (!isWindowsRemoteHost(host)) {
    return posixReadinessWaitCommand(host, remoteInstallDir, seconds)
  }
  return conidiadWindowsSlotOpCommand(host, remoteInstallDir, 'readiness-wait', [
    joinRemotePath(host, remoteInstallDir, CONIDIAD_READINESS_FILENAME),
    String(CONIDIAD_READINESS_MAX_BYTES),
    String(seconds)
  ])
}

export function parseConidiadReadinessWaitOutput(
  host: RemoteHostPlatform,
  output: string
): ConidiadReadinessParse {
  return parseConidiadReadinessOutput(
    isWindowsRemoteHost(host)
      ? (readConidiadWindowsEncodedAnswer(output, CONIDIAD_WINDOWS_READINESS_MARKER) ?? '')
      : withoutLaunchExitedMarker(output)
  )
}

export function conidiadLaunchExitedDuringWait(host: RemoteHostPlatform, output: string): boolean {
  return !isWindowsRemoteHost(host) && output.startsWith(`${CONIDIAD_LAUNCH_EXITED_MARKER}\n`)
}

function withoutLaunchExitedMarker(output: string): string {
  return output.startsWith(`${CONIDIAD_LAUNCH_EXITED_MARKER}\n`)
    ? output.slice(CONIDIAD_LAUNCH_EXITED_MARKER.length + 1)
    : output
}

export function readConidiadReadinessNowCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  // Windows host wait with zero delay substitutes for the unavailable head command.
  return isWindowsRemoteHost(host)
    ? conidiadReadinessWaitCommand(host, remoteInstallDir, 0)
    : readConidiadReadinessCommand(host, remoteInstallDir)
}
