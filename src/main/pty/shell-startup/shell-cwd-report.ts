// Encode only on folder changes; re-send each prompt so a child shell's report cannot stick.
export const BASH_CWD_REPORT_BLOCK = `__conidia_osc133_cwd_report() {
  if [[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" ]]; then
    # Virtual MSYS mounts need a native path probe; never publish them as Windows root folders.
    case "$PWD" in /[A-Za-z]|/[A-Za-z]/*|//*) ;; *) return 0 ;; esac
  fi
  if [[ "$PWD" != "\${__conidia_cwd_reported-}" ]]; then
    __conidia_cwd_reported=$PWD
    local LC_ALL=C __conidia_e= __conidia_c __conidia_i
    for (( __conidia_i = 0; __conidia_i < \${#PWD}; __conidia_i++ )); do
      __conidia_c=\${PWD:__conidia_i:1}
      case $__conidia_c in
        [A-Za-z0-9/._~-]) __conidia_e+=$__conidia_c ;;
        *) builtin printf -v __conidia_c '%d' "'$__conidia_c"; builtin printf -v __conidia_c '%%%02X' $(( __conidia_c & 255 )); __conidia_e+=$__conidia_c ;;
      esac
    done
    if [[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" && "$__conidia_e" != //* ]]; then
      __conidia_e="/\${__conidia_e:1:1}:/\${__conidia_e:3}"
    fi
    __conidia_cwd_encoded=$__conidia_e
  fi
  builtin printf '\\033]7;file://localhost%s\\007' "\${__conidia_cwd_encoded-}"
}`

export const ZSH_CWD_REPORT_BLOCK = `__conidia_cwd_report() {
  builtin emulate -L zsh
  builtin setopt no_multibyte
  if [[ $PWD != \${__conidia_cwd_reported-} ]]; then
    builtin typeset -g __conidia_cwd_reported=$PWD
    local __conidia_e= __conidia_c __conidia_i
    for (( __conidia_i = 1; __conidia_i <= $#PWD; __conidia_i++ )); do
      __conidia_c=$PWD[__conidia_i]
      case $__conidia_c in
        ([A-Za-z0-9/._~-]) __conidia_e+=$__conidia_c ;;
        (*) builtin printf -v __conidia_c '%d' "'$__conidia_c"; builtin printf -v __conidia_c '%%%02X' $(( __conidia_c & 255 )); __conidia_e+=$__conidia_c ;;
      esac
    done
    builtin typeset -g __conidia_cwd_encoded=$__conidia_e
  fi
  builtin printf '\\033]7;file://localhost%s\\007' "\${__conidia_cwd_encoded-}"
}`
