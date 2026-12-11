// A slot's PID marker can be empty or garbled after a crash; these shell pieces write it safely and judge it fail-closed.

/** Shell that records `value` at `path` via temp file and rename, so an interrupted write leaves no empty marker. */
export function writeConidiadPidAtomicallyCommand(value: string, path: string): string {
  return `echo ${value} > "${path}.tmp" && mv -f "${path}.tmp" "${path}"`
}

/** Defines `conidiad_slot_busy L S [B]` (0 another process's argv names an entry, 1 none, 2 unprovable) and `conidiad_unnamed`. */
export function posixSlotProcessScanShellFunction(): string {
  // The glob expands before this shell forks a reader, so only $$ and $PPID can be the probe.
  // A listed process whose argv cannot be read may run the slot, so it is unprovable, not absent.
  const viaProc =
    'for conidiad_sp in /proc/[0-9]*; do conidiad_sp=${conidiad_sp#/proc/}; ' +
    '{ [ "$conidiad_sp" = "$$" ] || [ "$conidiad_sp" = "$PPID" ]; } && continue; ' +
    'conidiad_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$conidiad_sp/cmdline") || ' +
    '{ [ -e "/proc/$conidiad_sp" ] && return 2; continue; }; ' +
    'case "$conidiad_sa" in *"$1"* | *"$2"*) return 0;; esac; ' +
    // Standalone Bun slots also run BUN_BE_BUN children (detached PTY daemon, CLI); match the server flag.
    'if [ -n "$3" ]; then case "$conidiad_sa" in *"$3 --json"*) return 0;; esac; fi; done; return 1;'
  // A subshell that has not exec'd ps yet carries this shell's argv, so skip this shell's children.
  // The match is printed, not exited on, so no shell's last-pipeline-stage semantics matter.
  const viaPs =
    'conidiad_sl=$(ps -A -ww -o pid= -o ppid= -o args= 2>/dev/null) && [ -n "$conidiad_sl" ] || return 2; ' +
    'conidiad_sm=$(printf "%s\\n" "$conidiad_sl" | while read -r conidiad_sp conidiad_spp conidiad_sa; do ' +
    '{ [ "$conidiad_sp" = "$$" ] || [ "$conidiad_sp" = "$PPID" ] || [ "$conidiad_spp" = "$$" ]; } && continue; ' +
    // The leading "(" keeps older bash parsers from closing $( at the pattern's ")".
    'case "$conidiad_sa" in (*"$1"* | *"$2"*) echo busy; break;; esac; ' +
    'if [ -n "$3" ]; then case "$conidiad_sa" in (*"$3 --json"*) echo busy; break;; esac; fi; done); ' +
    '[ -n "$conidiad_sm" ] && return 0; return 1;'
  return (
    `conidiad_slot_busy() { if [ -r /proc/self/cmdline ]; then ${viaProc} fi; ${viaPs} }; ` +
    // A marker naming no PID is stale only when no process runs this slot.
    'conidiad_unnamed() { conidiad_slot_busy "$conidiad_launcher" "$conidiad_server" "$conidiad_standalone"; ' +
    'case $? in 1) echo DEAD;; *) echo UNKNOWN;; esac; };'
  )
}
