/** Capture before Conidia inserts its managed-script shell. */
export const HOOK_PARENT_CAPTURE = 'CONIDIA_HOOK_AGENT_PID="${PPID:-}"; export CONIDIA_HOOK_AGENT_PID; '

const DARWIN_PS_CAPTURE = [
  '    conidia_agent_cmdline=$(exec /bin/ps -p "$conidia_agent_pid" -o ppid=,args= 2>/dev/null)',
  '    conidia_agent_cmdline=${conidia_agent_cmdline#"${conidia_agent_cmdline%%[! ]*}"}',
  '    conidia_agent_ppid=${conidia_agent_cmdline%% *}',
  '    conidia_agent_cmdline=${conidia_agent_cmdline#* }',
  '    conidia_agent_cmdline=${conidia_agent_cmdline#"${conidia_agent_cmdline%%[! ]*}"}',
  // Match the shell on argv[0] only: an agent's prompt in its args can quote this wrapper.
  '    case "${conidia_agent_cmdline%% *}" in sh|*/sh|dash|*/dash|bash|*/bash|zsh|*/zsh)',
  '      case "$conidia_agent_cmdline" in *CONIDIA_HOOK_AGENT_PID=*)',
  '        case "$conidia_agent_ppid" in ""|0|1|*[!0-9]*) ;; *) conidia_agent_pid=$conidia_agent_ppid ;; esac ;; esac ;; esac',
  // Match the host probe's timezone when comparing local-time lstart strings.
  '    conidia_agent_start=$(TZ=UTC0 LC_ALL=C exec /bin/ps -p "$conidia_agent_pid" -o lstart= 2>/dev/null)',
  '    conidia_agent_start=${conidia_agent_start#"${conidia_agent_start%%[! ]*}"}',
  '    conidia_agent_start=${conidia_agent_start%"${conidia_agent_start##*[! ]}"}',
  '    [ -z "$conidia_agent_start" ] || conidia_agent_process="{\\"pid\\":$conidia_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\"$conidia_agent_start\\"}"'
]

/** Linux reads /proc; macOS needs ps. With `reuseOnToolEvents`, a tool event (`conidia_hook_tool_event`, set by
 *  `buildPosixClaudeDecisionModeLines`) takes the pane's last ps answer for the same PID and launch; every other
 *  event asks ps again, and each Claude process sends SessionStart first, so a reused PID never inherits an old
 *  answer. Needs `buildPosixHookMetadataCacheLines` first. */
export function buildHookProcessCapture(options: { reuseOnToolEvents?: boolean } = {}): string[] {
  const darwin = options.reuseOnToolEvents
    ? [
        '    conidia_agent_cache= conidia_agent_cached= conidia_agent_header= conidia_agent_key="$conidia_agent_pid ${#CONIDIA_AGENT_LAUNCH_TOKEN}:${CONIDIA_AGENT_LAUNCH_TOKEN:-}"',
        // The pane's header cache file holds the record as its second line.
        '    if conidia_hook_cache_file; then',
        '      conidia_agent_cache=$conidia_hook_cache_path',
        '      conidia_hook_cache_read',
        '      conidia_agent_header=$conidia_hook_cache_line conidia_agent_cached=$conidia_hook_cache_agent',
        '    fi',
        `    case "\${conidia_hook_tool_event:-}:$conidia_agent_cached" in "1:$conidia_agent_key {\\"pid\\":$conidia_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\""?*'"}') conidia_agent_process=\${conidia_agent_cached#"$conidia_agent_key "} ;; esac`,
        '    if [ -z "$conidia_agent_process" ]; then',
        ...DARWIN_PS_CAPTURE.map((line) => `  ${line}`),
        // Only the hook's own caller (an unwrapped shell's PID is new on every run), only into a file the header
        // cache made, and never over another live agent sharing the pane, which would evict it on every switch.
        '      conidia_agent_owner=${conidia_agent_cached%% *}',
        '      case "$conidia_agent_owner" in ""|*[!0-9]*|"$conidia_agent_pid") ;; *) ! kill -0 "$conidia_agent_owner" 2>/dev/null || conidia_agent_cache= ;; esac',
        // A failed ps empties the record, so a later tool event can't reuse another process's answer.
        '      conidia_agent_record=${conidia_agent_process:+"$conidia_agent_key $conidia_agent_process"}',
        '      [ ! -f "$conidia_agent_cache" ] || [ "$conidia_agent_pid" != "${CONIDIA_HOOK_AGENT_PID:-}" ] || [ "$conidia_agent_cached" = "$conidia_agent_record" ] || conidia_hook_cache_write "$conidia_agent_cache" "$conidia_agent_header" "$conidia_agent_record"',
        '    fi'
      ]
    : DARWIN_PS_CAPTURE
  return [
    'conidia_agent_process= conidia_agent_pid="${CONIDIA_HOOK_AGENT_PID:-}"',
    // Field 2 after the command name is ppid; field 20 is the start time in clock ticks since boot.
    'conidia_agent_stat_fields() { conidia_agent_ppid=${2-}; conidia_agent_start=${20-}; }',
    '[ -z "${CONIDIA_PANE_KEY:-}" ] || case "$conidia_agent_pid" in ""|*[!0-9]*) ;; *)',
    '  if [ -r "/proc/$conidia_agent_pid/stat" ]; then',
    '    conidia_agent_stat= conidia_agent_line= conidia_agent_boot= conidia_agent_start= conidia_agent_ppid= conidia_agent_cmdline=',
    // Read to EOF: a command name may contain a newline, and the strip below takes the last ") ".
    '    while IFS= read -r conidia_agent_line || [ -n "$conidia_agent_line" ]; do conidia_agent_stat="$conidia_agent_stat$conidia_agent_line "; conidia_agent_line=; done 2>/dev/null < "/proc/$conidia_agent_pid/stat"',
    '    conidia_agent_stat_fields ${conidia_agent_stat##*) }',
    // agy runs hooks via `sh -c`; a shell that forks for it leaves $PPID on that short-lived wrapper.
    '    case "${conidia_agent_stat%%) *}" in *" (sh"|*" (dash"|*" (bash"|*" (zsh")',
    '      while IFS= read -r conidia_agent_line || [ -n "$conidia_agent_line" ]; do conidia_agent_cmdline="$conidia_agent_cmdline$conidia_agent_line "; conidia_agent_line=; done 2>/dev/null < "/proc/$conidia_agent_pid/cmdline"',
    '      case "$conidia_agent_cmdline" in *CONIDIA_HOOK_AGENT_PID=*)',
    '        case "$conidia_agent_ppid" in ""|0|1|*[!0-9]*) ;; *)',
    '          if [ -r "/proc/$conidia_agent_ppid/stat" ]; then',
    '            conidia_agent_pid=$conidia_agent_ppid conidia_agent_stat= conidia_agent_line= conidia_agent_start=',
    '            while IFS= read -r conidia_agent_line || [ -n "$conidia_agent_line" ]; do conidia_agent_stat="$conidia_agent_stat$conidia_agent_line "; conidia_agent_line=; done 2>/dev/null < "/proc/$conidia_agent_pid/stat"',
    '            conidia_agent_stat_fields ${conidia_agent_stat##*) }',
    '          fi ;; esac ;; esac ;; esac',
    '    IFS= read -r conidia_agent_boot 2>/dev/null < /proc/sys/kernel/random/boot_id',
    '    case "$conidia_agent_start" in ""|*[!0-9]*) ;; *)',
    '      [ -z "$conidia_agent_boot" ] || conidia_agent_process="{\\"pid\\":$conidia_agent_pid,\\"platform\\":\\"linux\\",\\"startTime\\":\\"$conidia_agent_boot:$conidia_agent_start\\"}" ;; esac',
    // Bash sets OSTYPE on macOS; other shells still ask uname.
    '  elif case "${OSTYPE-}" in darwin*) ;; *) [ "$(uname -s 2>/dev/null)" = Darwin ] ;; esac; then',
    ...darwin,
    '  fi ;;',
    'esac',
    ...buildHookTmuxPaneCapture()
  ]
}

/** A tmux pane's own server, socket and pane id: a hook from inside tmux names a conversation its
 *  server, not the Conidia pane, keeps alive; also a lookup hint for the host's attachment check. */
export function buildHookTmuxPaneCapture(): string[] {
  return [
    'conidia_tmux_pane=',
    'case "${TMUX_PANE:-}" in %[0-9]*) [ -z "${TMUX:-}" ] || conidia_tmux_pane="$TMUX_PANE ${TMUX%,*,*}" ;; esac',
    '[ "$conidia_tmux_pane" != "${CONIDIA_INHERITED_TMUX:-}" ] || conidia_tmux_pane='
  ]
}
