/** Whether any process runs from an conidiad slot: its server, or a terminal daemon a candidate spawned there, which outlives the candidate's stop. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { posixProcessArgsShellFunction } from '../../managed-server/install/conidiad-remote-host-support'
import { isConidiadInstallDirLive } from '../../managed-server/install/conidiad-remote-gc'
import {
  execCommand,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import type { ConidiadSlotOptions } from '../../managed-server/activation/conidiad-recovery-slot'

// Every shell running this probe carries it in argv, so the probe never counts itself.
const PROBE_MARKER = '__CONIDIA_SLOT_PROCESS_PROBE__'

/** Prints LIVE, DEAD or UNKNOWN; anything unreadable is UNKNOWN. */
export function wslConidiadSlotProcessProbeCommand(
  host: RemoteHostPlatform,
  slotDir: string,
  userDataDir: string
): string {
  const slot = quotePosixShell(`${slotDir.replace(/\/+$/u, '')}/`)
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  const inSlot =
    'grep -F -e "$conidiad_slot" -e "$conidiad_real/" | ' + `grep -vF -- ${PROBE_MARKER} | grep -q .`
  return [
    `conidiad_slot=${slot}; conidiad_ddir=${daemonDir}; : ${PROBE_MARKER};`,
    // Node realpaths its entry, so a daemon behind a symlinked home names the resolved slot.
    'conidiad_real=$(cd "$conidiad_slot" 2>/dev/null && pwd -P) && [ -n "$conidiad_real" ] || { echo UNKNOWN; exit 0; };',
    posixProcessArgsShellFunction(),
    // A live daemon whose pid file names it must be identified, not skipped.
    'for conidiad_df in "$conidiad_ddir"/daemon-v*.pid; do [ -f "$conidiad_df" ] || continue;',
    'conidiad_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$conidiad_df" | head -n 1);',
    '[ -n "$conidiad_dp" ] || continue; kill -0 "$conidiad_dp" 2>/dev/null || continue;',
    'conidiad_da=$(conidiad_args "$conidiad_dp") || { echo UNKNOWN; exit 0; };',
    `printf '%s\\n' "$conidiad_da" | ${inSlot} && { echo LIVE; exit 0; };`,
    'done;',
    // Capture first so the filters below never list themselves.
    'if conidiad_all=$(ps -ww -eo args= 2>/dev/null) && [ -n "$conidiad_all" ]; then :;',
    'elif [ -r /proc/self/cmdline ]; then',
    'conidiad_all=$(for conidiad_p in /proc/[0-9]*; do tr "\\000" " " < "$conidiad_p/cmdline" 2>/dev/null; echo; done);',
    'else echo UNKNOWN; exit 0; fi;',
    `if printf '%s\\n' "$conidiad_all" | ${inSlot}; then echo LIVE; else echo DEAD; fi`
  ].join(' ')
}

/** True unless both the server's pid file and a process scan prove nothing runs from the slot. */
export async function isWslConidiadSlotInUse(
  slot: ConidiadSlotOptions,
  slotDir: string
): Promise<boolean> {
  if (await isConidiadInstallDirLive(slot, slotDir)) {
    return true
  }
  try {
    const answer = await execCommand(
      slot.conn,
      wslConidiadSlotProcessProbeCommand(slot.host, slotDir, slot.userDataDir),
      { wrapCommand: true, signal: slot.signal }
    )
    return answer.trim().split('\n').at(-1)?.trim() !== 'DEAD'
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return true
  }
}
