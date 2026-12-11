// Windows operations use the host script; only POSIX command builders use this guard.
import {
  isWindowsRemoteHost,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

export class ConidiadRemoteLaunchUnsupportedError extends Error {
  readonly code = 'conidiad_remote_launch_unsupported_host'
  constructor(hostLabel: string) {
    super(
      `This conidiad command does not run on a ${hostLabel} host. The install transaction is ` +
        'host-agnostic, but this step is a POSIX command with a separate Windows path.'
    )
    this.name = 'ConidiadRemoteLaunchUnsupportedError'
  }
}

export function assertPosixConidiadHost(host: RemoteHostPlatform): void {
  if (isWindowsRemoteHost(host)) {
    throw new ConidiadRemoteLaunchUnsupportedError('Windows')
  }
}

/** Candidate stdout containing readiness; bounded below even if other output follows. */
export const CONIDIAD_READINESS_FILENAME = '.conidiad-readiness'
export const CONIDIAD_LOG_FILENAME = 'conidiad.log'
// Candidate stdout is untrusted in size; never read runaway output whole.
export const CONIDIAD_READINESS_MAX_BYTES = 256 * 1024

export const CONIDIAD_PID_FILENAME = '.conidiad-pid'
/** Pair the PID with boot ID and node name; shared home paths cannot identify a machine. */
export const CONIDIAD_PID_MACHINE_FILENAME = `${CONIDIAD_PID_FILENAME}-machine`
/** Emit nothing without a boot ID; launch and later wait compare this identity. */
export const CONIDIAD_LAUNCH_MACHINE_COMMAND = 'cat /proc/sys/kernel/random/boot_id&&uname -n'

/** Windows pairs PID with creation time because PID reuse alone cannot identify the process. */
export const CONIDIAD_WINDOWS_PROCESS_FILENAME = '.conidiad-process.json'

/** ESRCH text: bash, dash and BusyBox print "No such process"; zsh and ksh print it lowercase. */
export const POSIX_NO_SUCH_PROCESS_CASE = '*[Nn]"o such process"*'

/** kill -0 includes zombies; ps excludes them, while missing evidence conservatively retains the process. */
export function posixProcessAliveShellFunction(
  options: { refuseUnverifiable?: boolean } = {}
): string {
  // Destructive lifecycle steps need explicit absence; permission failures cannot prove exit.
  const probe = options.refuseUnverifiable
    ? 'probe_error=$(LC_ALL=C kill -0 "$1" 2>&1) || { ' +
      `case "$probe_error" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 1;; ` +
      '*) echo UNKNOWN; exit 0;; esac; }; '
    : 'kill -0 "$1" 2>/dev/null || return 1; '
  return (
    `conidiad_alive() { ${probe}` +
    'conidiad_stat=$(ps -o stat= -p "$1" 2>/dev/null) && [ -n "$conidiad_stat" ] || ' +
    // Field 3 of /proc/<pid>/stat follows the last ")": comm itself may hold spaces or parens.
    'conidiad_stat=$(cat "/proc/$1/stat" 2>/dev/null) && conidiad_stat=${conidiad_stat##*") "}; ' +
    'case "$conidiad_stat" in Z*) return 1;; esac; return 0; };'
  )
}

/** Prints a PID's argv; slim Linux images ship no ps, so fall back to /proc. */
export function posixProcessArgsShellFunction(): string {
  return (
    'conidiad_args() { conidiad_argv=$(ps -o args= -p "$1" 2>/dev/null) && [ -n "$conidiad_argv" ] || ' +
    '{ conidiad_argv=$(tr "\\000" " " 2>/dev/null < "/proc/$1/cmdline") || return 1; ' +
    // Kernel threads and zombies have no argv; their stat line still names them.
    '[ -n "$conidiad_argv" ] || conidiad_argv=$(cat "/proc/$1/stat" 2>/dev/null) || return 1; }; ' +
    'printf "%s\\n" "$conidiad_argv"; };'
  )
}
