/** macOS pins Local Network attribution at spawn: SSH-launched terminals can lose LAN access after sshd-session exits (Apple TN3179). Record the nearest session plus start time and matching slot PID; preserve earlier attribution while a live terminal daemon survives conidiad restarts. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { CONIDIAD_PID_FILENAME } from './conidiad-remote-host-support'

export const CONIDIAD_LAUNCH_SSH_SESSION_FILENAME = '.conidiad-launch-ssh-session'

const LOCAL_NETWORK_PRIVACY_MAJOR = 15
// Bounds the ancestor walk; real chains are a few processes deep.
const MAX_ANCESTOR_DEPTH = 32

export function recordsConidiadLaunchSshSession(host: RemoteHostPlatform): boolean {
  return host.os === 'darwin'
}

/** Choose the nearest sshd ancestor, which exits with this session; a listener farther up would remain alive. */
export function conidiadSshSessionAncestorShellFunction(): string {
  return (
    'conidiad_ssh_session() { conidiad_sp=$1; conidiad_si=0; ' +
    `while [ "$conidiad_si" -lt ${MAX_ANCESTOR_DEPTH} ]; do ` +
    'case "$conidiad_sp" in "" | *[!0-9]* | 0 | 1) return 1;; esac; ' +
    'conidiad_sc=$(ps -o comm= -p "$conidiad_sp" 2>/dev/null) || return 1; ' +
    'case "${conidiad_sc##*/}" in sshd*) ' +
    'conidiad_ss=$(ps -o lstart= -p "$conidiad_sp" 2>/dev/null) || return 1; ' +
    // Why unquoted: normalizes lstart's padding so a later read compares equal.
    'echo "$conidiad_sp" $conidiad_ss; return 0;; esac; ' +
    'conidiad_sp=$(ps -o ppid= -p "$conidiad_sp" 2>/dev/null | tr -d " "); ' +
    'conidiad_si=$((conidiad_si + 1)); done; return 1; };'
  )
}

/** Capture before detach without failing launch. */
export function captureConidiadLaunchSshSessionCommand(): string {
  return (
    `${conidiadSshSessionAncestorShellFunction()} ` +
    'conidiad_session=$(conidiad_ssh_session "$$" 2>/dev/null) || conidiad_session=;'
  )
}

function recordPath(host: RemoteHostPlatform, userDataDir: string): string {
  return quotePosixShell(joinRemotePath(host, userDataDir, CONIDIAD_LAUNCH_SSH_SESSION_FILENAME))
}

/** Return 0 for this root's live daemon, 1 for absence, 2 for unreadable argv; PID files alone may name recycled processes. */
function liveDaemonShellFunction(host: RemoteHostPlatform, userDataDir: string): string {
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  return (
    `conidiad_daemon_live() { conidiad_ddir=${daemonDir}; for conidiad_df in "$conidiad_ddir"/daemon-v*.pid; do ` +
    '[ -f "$conidiad_df" ] || continue; ' +
    'conidiad_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$conidiad_df" | head -n 1); ' +
    '[ -n "$conidiad_dp" ] || continue; ' +
    'kill -0 "$conidiad_dp" 2>/dev/null || continue; ' +
    'conidiad_da=$(ps -o args= -p "$conidiad_dp" 2>/dev/null); [ -n "$conidiad_da" ] || return 2; ' +
    'case "$conidiad_da" in *daemon-entry*"$conidiad_ddir"* | *"$conidiad_ddir"*daemon-entry*) return 0;; esac; ' +
    'done; return 1; };'
  )
}

/** After recording $!, preserve the live daemon's earlier session; otherwise record this launch's session. */
export function writeConidiadLaunchSshSessionCommand(
  host: RemoteHostPlatform,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  return (
    // First-deploy detach may run before conidiad creates its data root.
    `{ conidiad_bg=$!; ( umask 077; mkdir -p ${quotePosixShell(userDataDir)} ); ` +
    `${liveDaemonShellFunction(host, userDataDir)} ` +
    'conidiad_daemon_live; conidiad_dl=$?; ' +
    'if [ "$conidiad_dl" = 0 ]; then ' +
    `conidiad_prev=$(cat ${file}); rm -f ${file}; set -- $conidiad_prev; ` +
    `[ "$#" -lt 3 ] || { shift; ( umask 077; echo "$conidiad_bg" "$@" > ${file} ); }; ` +
    // Unreadable daemon identity leaves attribution unknown, never assigned to this launch.
    `elif [ "$conidiad_dl" = 2 ]; then rm -f ${file}; ` +
    `else rm -f ${file}; [ -z "$conidiad_session" ] || ` +
    `( umask 077; echo "$conidiad_bg" $conidiad_session > ${file} ); fi; :; } 2>/dev/null`
  )
}

export function conidiadLaunchSshSessionProbeCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, CONIDIAD_PID_FILENAME))
  return [
    'conidiad_mac=$(sw_vers -productVersion 2>/dev/null) || { echo NOT_APPLICABLE; exit 0; };',
    'conidiad_major=${conidiad_mac%%.*};',
    'case "$conidiad_major" in "" | *[!0-9]*) echo UNVERIFIABLE; exit 0;; esac;',
    `[ "$conidiad_major" -ge ${LOCAL_NETWORK_PRIVACY_MAJOR} ] || { echo NOT_APPLICABLE; exit 0; };`,
    `conidiad_rec=$(cat ${file} 2>/dev/null) || { echo NOT_RECORDED; exit 0; };`,
    `conidiad_pid=$(cat ${pidFile} 2>/dev/null);`,
    'set -- $conidiad_rec;',
    'case "$1:$2" in *[!0-9:]* | :* | *:) echo NOT_RECORDED; exit 0;; esac;',
    '[ "$1" = "$conidiad_pid" ] || { echo NOT_RECORDED; exit 0; };',
    'conidiad_sshd=$2; shift 2; conidiad_want=$*;',
    // A ps that can't list this shell can't prove another process absent.
    'ps -o pid= -p "$$" >/dev/null 2>&1 || { echo UNVERIFIABLE; exit 0; };',
    'conidiad_now=$(ps -o lstart= -p "$conidiad_sshd" 2>/dev/null); conidiad_now=$(echo $conidiad_now);',
    // A reused PID with another start time is a different process: the session is gone.
    'if [ -z "$conidiad_now" ] || [ "$conidiad_now" != "$conidiad_want" ]; then echo EXITED; else echo LIVE; fi'
  ].join(' ')
}

/** `not-recorded` covers older launches and clients: the condition is unknown, never assumed. */
export type ConidiadLaunchSshSession =
  | 'live'
  | 'exited'
  | 'unverifiable'
  | 'not-recorded'
  | 'not-applicable'

export function parseConidiadLaunchSshSession(output: string): ConidiadLaunchSshSession {
  switch (output.trim().split('\n').pop()?.trim() ?? '') {
    case 'LIVE':
      return 'live'
    case 'EXITED':
      return 'exited'
    case 'NOT_RECORDED':
      return 'not-recorded'
    case 'NOT_APPLICABLE':
      return 'not-applicable'
    default:
      return 'unverifiable'
  }
}
