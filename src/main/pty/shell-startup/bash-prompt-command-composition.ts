export const BASH_PROMPT_COMMAND_COMPOSITION_BLOCK = `# Finish bash-preexec's deferred install now; composing PROMPT_COMMAND would strand its install string.
# Not under function tracing: there Conidia's chained DEBUG trap fires preexec during prompt hooks, pairing the wrong command.
# Not for a multi-element PROMPT_COMMAND before bash 5.1: the install rewrites only element 0, so preexec reports the later elements.
if [[ -n "\${__bp_install_string:-}" && -z "\${__bp_enable_subshells:-}" && ! -o functrace && "\${PROMPT_COMMAND[*]:-}" == *"$__bp_install_string"* ]] &&
  ! shopt -q extdebug &&
  { [[ "\${!PROMPT_COMMAND[*]}" == 0 ]] || (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); }; then
  # Its recursion guards skip the install's precmd run (the first prompt runs it) and keep this rcfile out of preexec.
  __bp_inside_precmd=1 __bp_inside_preexec=1
  eval "$__bp_install_string"
  __bp_preexec_interactive_mode=""
  __bp_inside_precmd=0 __bp_inside_preexec=0
fi
__conidia_normalize_prompt_command_part() {
  local __conidia_value="$1" __conidia_output_name="$2" __conidia_character __conidia_chunk
  local __conidia_value_length=\${#1} __conidia_suffix_length=0 __conidia_backslash_length=0
  local __conidia_output_length __conidia_scan_start
  while (( __conidia_value_length - __conidia_suffix_length >= 1024 )); do
    __conidia_scan_start=$(( __conidia_value_length - __conidia_suffix_length - 1024 ))
    __conidia_chunk="\${__conidia_value:__conidia_scan_start:1024}"
    case "$__conidia_chunk" in
      *[!$' \\t\\n;']*) break ;;
      *) __conidia_suffix_length=$(( __conidia_suffix_length + 1024 )) ;;
    esac
  done
  while (( __conidia_suffix_length < __conidia_value_length )); do
    __conidia_character="\${__conidia_value: -__conidia_suffix_length - 1:1}"
    case "$__conidia_character" in
      ' '|$'\\t'|$'\\n'|';') __conidia_suffix_length=$(( __conidia_suffix_length + 1 )) ;;
      *) break ;;
    esac
  done
  __conidia_output_length=$(( \${#__conidia_value} - __conidia_suffix_length ))
  while (( __conidia_output_length - __conidia_backslash_length >= 1024 )); do
    __conidia_scan_start=$(( __conidia_output_length - __conidia_backslash_length - 1024 ))
    __conidia_chunk="\${__conidia_value:__conidia_scan_start:1024}"
    case "$__conidia_chunk" in
      *[!\\\\]*) break ;;
      *) __conidia_backslash_length=$(( __conidia_backslash_length + 1024 )) ;;
    esac
  done
  while (( __conidia_backslash_length < __conidia_output_length )); do
    __conidia_character="\${__conidia_value:__conidia_output_length - __conidia_backslash_length - 1:1}"
    [[ "$__conidia_character" == '\\' ]] || break
    __conidia_backslash_length=$(( __conidia_backslash_length + 1 ))
  done
  # Preserve the first separator when an odd backslash run escapes it.
  if (( __conidia_suffix_length > 0 && __conidia_backslash_length % 2 == 1 )); then
    __conidia_suffix_length=$(( __conidia_suffix_length - 1 ))
    __conidia_backslash_length=0
  fi
  __conidia_output_length=$(( \${#__conidia_value} - __conidia_suffix_length ))
  __conidia_value="\${__conidia_value:0:__conidia_output_length}"
  # Bash 4.4-5.0 scalar prompt evaluation preserves an odd terminal backslash.
  if (( __conidia_suffix_length == 0 && ((BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 4) || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] == 0)) && __conidia_backslash_length % 2 == 1 )); then
    __conidia_value="$__conidia_value\\\\"
  fi
  printf -v "$__conidia_output_name" '%s' "$__conidia_value"
}
__conidia_restore_prompt_status() {
  return "$1"
}
__conidia_update_user_debug_trap() {
  local __conidia_debug_trap_spec="$1" __conidia_unchanged_debug_trap_spec="$2"
  local __conidia_debug_trap_command
  [[ "$__conidia_debug_trap_spec" != "$__conidia_unchanged_debug_trap_spec" ]] || return 0
  [[ "$__conidia_debug_trap_spec" != "trap -- '__conidia_osc133_preexec' DEBUG" ]] || return 0
  if [[ -z "$__conidia_debug_trap_spec" ]]; then
    __conidia_user_debug_trap=""
    unset __conidia_chained_debug_trap
    return 0
  fi
  __conidia_debug_trap_command="\${__conidia_debug_trap_spec#trap -- }"
  __conidia_debug_trap_command="\${__conidia_debug_trap_command% DEBUG}"
  eval "__conidia_user_debug_trap=$__conidia_debug_trap_command"
  unset __conidia_chained_debug_trap
}
__conidia_run_user_debug_trap() {
  if [[ -n "\${__conidia_user_debug_trap:-}" ]]; then
    eval "$__conidia_user_debug_trap" || true
  fi
}
__conidia_adopt_outer_debug_trap() {
  local __conidia_debug_trap_spec="\${__conidia_outer_debug_trap_spec:-}"
  unset __conidia_outer_debug_trap_spec
  __conidia_update_user_debug_trap "$__conidia_debug_trap_spec" "trap -- '__conidia_osc133_preexec' DEBUG"
}
__conidia_run_prompt_command_array() {
  local __conidia_exit_code="\${__conidia_prompt_status:-$?}" __conidia_prompt_part __conidia_prompt_index __conidia_user_count
  local __conidia_suffix_part
  local __conidia_final_prompt_command
  local __conidia_in_prompt_dispatch=1 __conidia_dispatching_user_prompt_command=""
  unset __conidia_prompt_status
  __conidia_adopt_outer_debug_trap
  trap '__conidia_osc133_preexec' DEBUG
  for __conidia_prompt_part in "\${__conidia_prompt_command_prefix[@]+"\${__conidia_prompt_command_prefix[@]}"}"; do
    if (( __conidia_exit_code == 0 )); then
      eval "$__conidia_prompt_part"
    else
      __conidia_restore_prompt_status "$__conidia_exit_code" || eval "$__conidia_prompt_part"
    fi
  done
  __conidia_user_count=0
  for __conidia_prompt_part in "\${__conidia_prompt_command_array[@]+"\${__conidia_prompt_command_array[@]}"}"; do
    __conidia_user_count=$(( __conidia_user_count + 1 ))
  done
  for (( __conidia_prompt_index = 0; __conidia_prompt_index + 1 < __conidia_user_count; __conidia_prompt_index++ )); do
    __conidia_prompt_part="\${__conidia_prompt_command_array[__conidia_prompt_index]}"
    __conidia_dispatching_user_prompt_command=1
    if (( __conidia_exit_code == 0 )); then
      eval "$__conidia_prompt_part"
    else
      __conidia_restore_prompt_status "$__conidia_exit_code" || eval "$__conidia_prompt_part"
    fi
    __conidia_dispatching_user_prompt_command=""
  done
  if (( __conidia_user_count > 0 )); then
    __conidia_prompt_part="\${__conidia_prompt_command_array[__conidia_user_count - 1]}"
    # Why: keep the final user hook and Conidia suffixes in one status-preserving eval.
    __conidia_final_prompt_command='eval "$__conidia_prompt_part"'
    for __conidia_suffix_part in "\${__conidia_prompt_command_suffix[@]+"\${__conidia_prompt_command_suffix[@]}"}"; do
      __conidia_final_prompt_command+=$'\\n'"$__conidia_suffix_part"
    done
    __conidia_dispatching_user_prompt_command=1
    if (( __conidia_exit_code == 0 )); then
      eval "$__conidia_final_prompt_command"
    else
      __conidia_restore_prompt_status "$__conidia_exit_code" || eval "$__conidia_final_prompt_command"
    fi
    __conidia_dispatching_user_prompt_command=""
  else
    for __conidia_prompt_part in "\${__conidia_prompt_command_suffix[@]+"\${__conidia_prompt_command_suffix[@]}"}"; do
      if (( __conidia_exit_code == 0 )); then
        eval "$__conidia_prompt_part"
      else
        __conidia_restore_prompt_status "$__conidia_exit_code" || eval "$__conidia_prompt_part"
      fi
    done
  fi
  return "$__conidia_exit_code"
}
__conidia_finish_legacy_prompt_dispatch() {
  local __conidia_suffix_part
  if [[ -n "\${__conidia_in_prompt_command:-}" ]]; then
    for __conidia_suffix_part in "\${__conidia_prompt_command_suffix[@]+"\${__conidia_prompt_command_suffix[@]}"}"; do
      eval "$__conidia_suffix_part"
    done
  fi
}
__conidia_normalize_prompt_command() {
  [[ -z "\${__conidia_prompt_command_normalized:-}" ]] || return 0
  local __conidia_prompt_part
  local -a __conidia_normalized=()
  for __conidia_prompt_part in "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}"; do
    __conidia_normalize_prompt_command_part "$__conidia_prompt_part" __conidia_prompt_part
    [[ -n "$__conidia_prompt_part" ]] && __conidia_normalized+=("$__conidia_prompt_part")
  done
  __conidia_prompt_command_normalized=1
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND=("\${__conidia_normalized[@]+"\${__conidia_normalized[@]}"}")
  else
    __conidia_prompt_command_array=("\${__conidia_normalized[@]+"\${__conidia_normalized[@]}"}")
    __conidia_prompt_command_prefix=()
    __conidia_prompt_command_suffix=()
    unset PROMPT_COMMAND
    # Why: PID scope distinguishes legacy prompt dispatch from ordinary user command text.
    __conidia_prompt_status_variable="__conidia_prompt_status_$$"
    __conidia_prompt_status_capture_command="$__conidia_prompt_status_variable=\\$?"
    __conidia_prompt_status_value="\\\${$__conidia_prompt_status_variable}"
    # Why: a changed DEBUG trap misses the capture command, and bash <= 4.3 reverts traps set in functions.
    PROMPT_COMMAND="$__conidia_prompt_status_capture_command; __conidia_in_legacy_prompt_wrapper=1; __conidia_prompt_status=$__conidia_prompt_status_value"'; __conidia_prompt_had_functrace=""; if [[ -o functrace ]]; then __conidia_prompt_had_functrace=1; set +T; fi; __conidia_outer_debug_trap_spec="$(trap -p DEBUG)"; [[ -z "$__conidia_prompt_had_functrace" ]] || set -T; unset __conidia_prompt_had_functrace; __conidia_run_prompt_command_array; __conidia_finish_legacy_prompt_dispatch; trap __conidia_osc133_preexec DEBUG; unset __conidia_in_legacy_prompt_wrapper'
  fi
}
__conidia_prepend_prompt_command() {
  local command="$1"
  __conidia_normalize_prompt_command
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND=("$command" "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}")
  else
    __conidia_prompt_command_prefix=("$command" "\${__conidia_prompt_command_prefix[@]+"\${__conidia_prompt_command_prefix[@]}"}")
  fi
}
__conidia_append_prompt_command() {
  local command="$1"
  __conidia_normalize_prompt_command
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND+=("$command")
  else
    __conidia_prompt_command_suffix+=("$command")
  fi
}`
