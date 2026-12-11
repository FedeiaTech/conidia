import { basename, win32 as pathWin32 } from 'node:path'

export const POSIX_SHELL_STARTUP_COMMAND_ENV = 'CONIDIA_POSIX_SHELL_STARTUP_COMMAND'

export function supportsPosixShellStartupCommand(shellPath: string): boolean {
  const shellName = pathWin32.basename(basename(shellPath)).toLowerCase()
  return shellName === 'bash' || shellName === 'zsh' || shellName === 'fish'
}

export function getBashStartupCommandPromptBlock(): string {
  return `if [[ \${${POSIX_SHELL_STARTUP_COMMAND_ENV}+present} == present ]]; then
  __conidia_remove_startup_command_prompt_hook() {
    local __conidia_item
    local -a __conidia_remaining=()
    if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
      for __conidia_item in "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}"; do
        [[ "$__conidia_item" == "__conidia_run_startup_command" ]] || __conidia_remaining+=("$__conidia_item")
      done
      PROMPT_COMMAND=("\${__conidia_remaining[@]+"\${__conidia_remaining[@]}"}")
    else
      for __conidia_item in "\${__conidia_prompt_command_suffix[@]+"\${__conidia_prompt_command_suffix[@]}"}"; do
        [[ "$__conidia_item" == "__conidia_run_startup_command" ]] || __conidia_remaining+=("$__conidia_item")
      done
      __conidia_prompt_command_suffix=("\${__conidia_remaining[@]+"\${__conidia_remaining[@]}"}")
    fi
  }
  __conidia_run_startup_command() {
    local __conidia_command="$${POSIX_SHELL_STARTUP_COMMAND_ENV}" __conidia_status
    unset ${POSIX_SHELL_STARTUP_COMMAND_ENV}
    __conidia_remove_startup_command_prompt_hook
    unset -f __conidia_remove_startup_command_prompt_hook
    builtin history -s "$__conidia_command" 2>/dev/null || true
    builtin printf '%s\n' "$__conidia_command"
    eval "$__conidia_command"
    __conidia_status=$?
    unset -f __conidia_run_startup_command
    return "$__conidia_status"
  }
  __conidia_append_prompt_command "__conidia_run_startup_command"
fi`
}
