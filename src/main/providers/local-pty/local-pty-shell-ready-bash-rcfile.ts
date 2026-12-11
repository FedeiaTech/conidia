import { BASH_CWD_REPORT_BLOCK } from '../../pty/shell-startup/shell-cwd-report'
/** Bash has one --rcfile wrapper, so login startup, OSC hooks and readiness share this file. */
import { BASH_PROMPT_COMMAND_COMPOSITION_BLOCK } from '../../pty/shell-startup/bash-prompt-command-composition'
import { CONIDIA_CLI_POSIX_PATH_RESTORE } from '../../../shared/shell/launch/conidia-cli-shell-path'
import { MANAGED_DATA_ACCOUNT_POSIX_RESTORE } from '../../../shared/shell/launch/agents/managed-data-account-shell'
import { WSL_MANAGED_CLI_PATH_RESTORE } from '../../wsl/execution/wsl-managed-cli-path-restore'
import { getPosixOmpShellWrapper } from '../../pty/shell-startup/omp-shell-wrapper'
import { getPosixCodexShellLaunchPreflight } from '../../../shared/shell/launch/agents/codex-shell-function'
import { getPosixClaudeShellFunction } from '../../../shared/shell/launch/agents/claude-shell-function'
import { getBashStartupCommandPromptBlock } from '../../pty/shell-startup/posix-shell-startup-command'
import {
  BASH_FEATURE_CHANNEL_BLOCK,
  SHELL_STARTUP_IDENTITY_MARKER_BLOCK
} from '../../pty/shell-startup/shell-templates'
import { SHELL_READY_MARKER_ESCAPED } from './local-pty-shell-ready-marker'

export function getBashShellReadyRcfileContent(): string {
  return `# Conidia bash shell-ready wrapper
${BASH_FEATURE_CHANNEL_BLOCK}
${SHELL_STARTUP_IDENTITY_MARKER_BLOCK}
# Consume feature selection before startup files can inherit it into children.
__conidia_ready_marker=""
__conidia_has_feature ready && __conidia_ready_marker=1
unset _conidia_shell_features
unset -f __conidia_has_feature
[[ -f /etc/profile ]] && source /etc/profile
if [[ -f "$HOME/.bash_profile" ]]; then
  source "$HOME/.bash_profile"
elif [[ -f "$HOME/.bash_login" ]]; then
  source "$HOME/.bash_login"
elif [[ -f "$HOME/.profile" ]]; then
  source "$HOME/.profile"
fi
# Older readline needs explicit bracketed paste so multiline prompts do not submit each newline.
[[ $- == *i* ]] && bind 'set enable-bracketed-paste on' 2>/dev/null
# Login profiles may already source .bashrc; sourcing it again would duplicate PATH, hooks and prompt setup.
__conidia_restore_agent_teams_path() {
  [[ -n "\${CONIDIA_AGENT_TEAMS_SHIM_DIR:-}" ]] || return 0
  case "$PATH" in
    "\${CONIDIA_AGENT_TEAMS_SHIM_DIR}"|"\${CONIDIA_AGENT_TEAMS_SHIM_DIR}:"*) return 0 ;;
  esac
  export PATH="\${CONIDIA_AGENT_TEAMS_SHIM_DIR}:$PATH"
}
__conidia_restore_agent_teams_path
${CONIDIA_CLI_POSIX_PATH_RESTORE}
${WSL_MANAGED_CLI_PATH_RESTORE}
# Restore Conidia-managed config after user startup files may override it.
[[ -n "\${CONIDIA_OPENCODE_CONFIG_DIR:-}" ]] && export OPENCODE_CONFIG_DIR="\${CONIDIA_OPENCODE_CONFIG_DIR}"
${MANAGED_DATA_ACCOUNT_POSIX_RESTORE}
[[ -n "\${CONIDIA_MIMOCODE_CONFIG_DIR:-}" ]] && export MIMOCODE_CONFIG_DIR="\${CONIDIA_MIMOCODE_CONFIG_DIR}"
${getPosixOmpShellWrapper()}
# Profile scripts must not replace Conidia's runtime CODEX_HOME.
[[ -n "\${CONIDIA_CODEX_HOME:-}" ]] && export CODEX_HOME="\${CONIDIA_CODEX_HOME}"
${getPosixCodexShellLaunchPreflight() + getPosixClaudeShellFunction()}
${BASH_CWD_REPORT_BLOCK}
# OSC 133 C/D clears agent status after interrupted CLIs exit without sending Stop/SessionEnd hooks.
__conidia_initializing_wrapper=1
__conidia_osc133_precmd() {
  local exit_code=$?
  __conidia_in_prompt_command=1
  __conidia_osc133_cwd_report
  if [[ -n "\${__conidia_in_command:-}" ]]; then
    printf "\\033]133;D;%s\\007" "$exit_code"
    unset __conidia_in_command
  fi
  printf "\\033]133;A\\007"
  return "$exit_code"
}
__conidia_osc133_prompt_done() {
  # functrace runs DEBUG inside the adoption helpers; keep the prompt flag set so they cannot emit C.
  __conidia_adopt_outer_debug_trap
  unset __conidia_in_prompt_command
  trap '__conidia_osc133_preexec' DEBUG
}
__conidia_osc133_preexec() {
  if [[ -n "\${__conidia_prompt_status_capture_command:-}" && "$BASH_COMMAND" == "$__conidia_prompt_status_capture_command" ]]; then
    unset __conidia_initial_prompt
    __conidia_in_legacy_prompt_wrapper=1
    return 0
  fi
  if [[ -n "\${__conidia_initializing_wrapper:-}\${__conidia_in_debug_capture:-}\${__conidia_initial_prompt:-}\${__conidia_in_prompt_dispatch:-}\${__conidia_in_legacy_prompt_wrapper:-}\${__conidia_in_prompt_command:-}" ]]; then
    [[ -z "\${__conidia_initializing_wrapper:-}\${__conidia_in_debug_capture:-}" ]] || return 0
    if [[ -n "\${__conidia_initial_prompt:-}" && "$BASH_COMMAND" == "__conidia_osc133_precmd" ]]; then
      unset __conidia_initial_prompt; return 0
    fi
    if [[ -n "\${__conidia_in_prompt_dispatch:-}" ]]; then
      [[ -n "\${__conidia_dispatching_user_prompt_command:-}" ]] || return 0
      if [[ "\${FUNCNAME[1]:-}" == "__conidia_run_prompt_command_array" ]]; then
        case "$BASH_COMMAND" in
          '(( __conidia_exit_code == 0 ))'|'__conidia_restore_prompt_status "$__conidia_exit_code"'|'eval "$__conidia_prompt_part"'|'eval "$__conidia_final_prompt_command"'|__conidia_dispatching_user_prompt_command=*|__conidia_osc133_precmd|__conidia_osc133_prompt_done|__conidia_prompt_mark) return 0 ;;
        esac
      fi
    elif [[ "\${FUNCNAME[1]:-}" == "__conidia_run_prompt_command_array" || "$BASH_COMMAND" == "__conidia_run_prompt_command_array" ]]; then
      return 0
    fi
    [[ -z "\${__conidia_in_legacy_prompt_wrapper:-}" || -n "\${__conidia_dispatching_user_prompt_command:-}" ]] || return 0
    if [[ -n "\${__conidia_in_prompt_command:-}" && "$BASH_COMMAND" == "__conidia_in_debug_capture=1" ]]; then
      return 0
    fi
  fi
  case "\${FUNCNAME[1]:-}" in __conidia_osc133_*|__conidia_prompt_mark|__conidia_restore_prompt_status) return 0 ;; esac
  case "$BASH_COMMAND" in __conidia_osc133_precmd|__conidia_osc133_prompt_done|__conidia_prompt_mark) return 0 ;; esac
  __conidia_run_user_debug_trap
  [[ -z "\${__conidia_in_prompt_command:-}" ]] || return 0
  [[ -z "\${__conidia_in_command:-}" ]] || return 0
  # functrace subshells (e.g. PS0 $(...)) inherit this trap but cannot set __conidia_in_command here.
  (( BASH_SUBSHELL == 0 )) || return 0
  # DEBUG runs per simple command; chained traps may reenter for the same foreground command.
  printf "\\033]133;C\\007"
  __conidia_in_command=1
}
${BASH_PROMPT_COMMAND_COMPOSITION_BLOCK}
# Capture $? before the user's PROMPT_COMMAND chain mutates it.
__conidia_prepend_prompt_command "__conidia_osc133_precmd"
# Mark readiness after user prompt setup without rerunning startup files.
if [[ -n "$__conidia_ready_marker" ]]; then
  __conidia_prompt_mark() {
    printf "${SHELL_READY_MARKER_ESCAPED}"
  }
  __conidia_append_prompt_command "__conidia_prompt_mark"
fi
__conidia_append_prompt_command '__conidia_in_debug_capture=1; __conidia_prompt_had_functrace=""; if [[ -o functrace ]]; then __conidia_prompt_had_functrace=1; set +T; fi; __conidia_outer_debug_trap_spec="$(trap -p DEBUG)"; [[ -z "$__conidia_prompt_had_functrace" ]] || set -T; unset __conidia_prompt_had_functrace __conidia_in_debug_capture'
__conidia_append_prompt_command "__conidia_osc133_prompt_done"
${getBashStartupCommandPromptBlock()}
__conidia_had_functrace=""
[[ -o functrace ]] && __conidia_had_functrace=1
set +T
__conidia_debug_trap_spec="$(trap -p DEBUG)"
[[ -z "$__conidia_had_functrace" ]] || set -T
if [[ -n "$__conidia_debug_trap_spec" && "$__conidia_debug_trap_spec" != "trap -- '__conidia_osc133_preexec' DEBUG" ]]; then
  __conidia_debug_trap_command="\${__conidia_debug_trap_spec#trap -- }"
  __conidia_debug_trap_command="\${__conidia_debug_trap_command% DEBUG}"
  eval "__conidia_user_debug_trap=$__conidia_debug_trap_command"
fi
unset __conidia_debug_trap_spec __conidia_debug_trap_command __conidia_had_functrace
unset -f __conidia_normalize_prompt_command_part __conidia_normalize_prompt_command __conidia_prepend_prompt_command __conidia_append_prompt_command
unset __conidia_prompt_command_normalized
# Arm DEBUG after wrapper setup to avoid fake foreground C/D events before the first prompt.
__conidia_initial_prompt=1
trap '__conidia_osc133_preexec' DEBUG
unset __conidia_initializing_wrapper
`
}
